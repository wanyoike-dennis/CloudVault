import io
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock, patch
from uuid import uuid4

from fastapi import HTTPException

from app.api.routes.files import (
    _owned_version,
    list_file_versions,
    upload_file,
    restore_file_version,
    upload_file_version,
)
from app.models import ActivityLog, FileVersion


class FileVersionRouteTests(TestCase):
    def setUp(self):
        self.user = SimpleNamespace(id=uuid4())
        self.file = SimpleNamespace(
            id=uuid4(),
            owner_id=self.user.id,
            storage_key=f"{self.user.id}/{uuid4().hex}",
            original_name="report.pdf",
            mime_type="application/pdf",
            size_bytes=100,
            checksum="old-checksum",
            current_version=1,
            deleted_at=None,
        )
        self.db = MagicMock()

    def test_version_lookup_is_scoped_to_the_requested_file(self):
        self.db.scalar.return_value = None

        with self.assertRaises(HTTPException) as error:
            _owned_version(self.db, self.file.id, uuid4())

        self.assertEqual(error.exception.status_code, 404)

    @patch("app.api.routes.files.save_upload", return_value=("initial/key", 12, "initial-checksum"))
    def test_first_upload_creates_version_one(self, save_upload):
        uploaded = SimpleNamespace(
            filename="report.pdf",
            file=io.BytesIO(b"initial bytes"),
            content_type="application/pdf",
        )

        def assign_file_id():
            self.db.add.call_args.args[0].id = self.file.id

        self.db.flush.side_effect = assign_file_id
        result = upload_file(uploaded, None, self.db, self.user)

        self.assertEqual(result.current_version, 1)
        version = self.db.add.call_args_list[1].args[0]
        self.assertIsInstance(version, FileVersion)
        self.assertEqual(version.version_number, 1)
        self.assertEqual(version.storage_key, "initial/key")
        self.db.commit.assert_called_once()
        save_upload.assert_called_once()

    @patch("app.api.routes.files._owned_file")
    def test_list_versions_requires_file_ownership(self, owned_file):
        owned_file.return_value = self.file
        versions = [SimpleNamespace(version_number=2), SimpleNamespace(version_number=1)]
        self.db.scalars.return_value.all.return_value = versions

        result = list_file_versions(self.file.id, self.db, self.user)

        self.assertEqual(result, versions)
        owned_file.assert_called_once_with(self.db, self.file.id, self.user.id)

    @patch("app.api.routes.files._next_version_number", return_value=2)
    @patch("app.api.routes.files.save_upload", return_value=("new/key", 250, "new-checksum"))
    @patch("app.api.routes.files._owned_file")
    def test_upload_creates_new_immutable_version_and_updates_current_file(
        self, owned_file, save_upload, next_version
    ):
        owned_file.return_value = self.file
        uploaded = SimpleNamespace(file=io.BytesIO(b"new content"), content_type="application/pdf")

        result = upload_file_version(self.file.id, uploaded, self.db, self.user)

        self.assertIsInstance(result, FileVersion)
        self.assertEqual(result.version_number, 2)
        self.assertEqual(result.storage_key, "new/key")
        self.assertEqual(self.file.storage_key, "new/key")
        self.assertEqual(self.file.size_bytes, 250)
        self.assertEqual(self.file.checksum, "new-checksum")
        self.assertEqual(self.file.current_version, 2)
        self.db.commit.assert_called_once()
        self.assertEqual(self.db.add.call_args_list[1].args[0].action, "file.version_uploaded")
        save_upload.assert_called_once()

    @patch("app.api.routes.files._next_version_number", return_value=3)
    @patch("app.api.routes.files.copy_stored_file", return_value=("restored/key", 100, "restored-checksum"))
    @patch("app.api.routes.files._owned_version")
    @patch("app.api.routes.files._owned_file")
    def test_restore_creates_a_new_version_without_mutating_source_history(
        self, owned_file, owned_version, copy_version, next_version
    ):
        owned_file.return_value = self.file
        source = SimpleNamespace(
            id=uuid4(),
            version_number=1,
            storage_key="old/version",
            mime_type="application/pdf",
        )
        owned_version.return_value = source

        result = restore_file_version(
            self.file.id, source.id, self.db, self.user
        )

        self.assertEqual(result.version_number, 3)
        self.assertEqual(result.storage_key, "restored/key")
        self.assertEqual(self.file.current_version, 3)
        self.assertEqual(self.file.storage_key, "restored/key")
        self.assertEqual(source.storage_key, "old/version")
        self.assertEqual(self.db.add.call_args_list[1].args[0].action, "file.version_restored")
        self.assertEqual(
            self.db.add.call_args_list[1].args[0].details,
            {"restored_from_version": 1, "new_version": 3},
        )
        self.db.commit.assert_called_once()
        copy_version.assert_called_once_with(self.user.id, "old/version")


if __name__ == "__main__":
    import unittest
    unittest.main()
