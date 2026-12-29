from datetime import datetime, timezone
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock, patch
from uuid import uuid4

from fastapi import HTTPException

from app.api.routes.files import (
    _owned_deleted_file,
    list_recycle_bin,
    permanently_delete_file,
    restore_file,
)
from app.models import ActivityLog


class RecycleBinRouteTests(TestCase):
    def setUp(self):
        self.user = SimpleNamespace(id=uuid4())
        self.file = SimpleNamespace(
            id=uuid4(),
            owner_id=self.user.id,
            storage_key=f"{self.user.id}/{uuid4().hex}",
            original_name="report.pdf",
            deleted_at=datetime.now(timezone.utc),
        )
        self.db = MagicMock()

    def test_deleted_file_lookup_returns_404_when_file_is_not_in_users_bin(self):
        self.db.scalar.return_value = None

        with self.assertRaises(HTTPException) as error:
            _owned_deleted_file(self.db, self.file.id, self.user.id)

        self.assertEqual(error.exception.status_code, 404)

    def test_recycle_bin_lists_deleted_files_for_current_user(self):
        self.db.scalars.return_value.all.return_value = [self.file]

        result = list_recycle_bin(self.db, self.user)

        self.assertEqual(result, [self.file])
        self.db.scalars.assert_called_once()

    @patch("app.api.routes.files._owned_deleted_file")
    def test_restore_clears_deleted_timestamp_and_records_activity(self, owned_file):
        owned_file.return_value = self.file

        result = restore_file(self.file.id, self.db, self.user)

        self.assertIs(result, self.file)
        self.assertIsNone(self.file.deleted_at)
        self.db.commit.assert_called_once()
        self.db.refresh.assert_called_once_with(self.file)
        activity = self.db.add.call_args.args[0]
        self.assertIsInstance(activity, ActivityLog)
        self.assertEqual(activity.action, "file.restored")

    @patch("app.api.routes.files.remove_stored_file")
    @patch("app.api.routes.files._owned_deleted_file")
    def test_permanent_delete_removes_metadata_and_private_object(
        self, owned_file, remove_object
    ):
        owned_file.return_value = self.file

        calls = []
        remove_object.side_effect = lambda _key: calls.append("remove_object")
        self.db.delete.side_effect = lambda _file: calls.append("delete_metadata")
        self.db.commit.side_effect = lambda: calls.append("commit")

        result = permanently_delete_file(self.file.id, self.db, self.user)

        self.assertIsNone(result)
        self.assertEqual(calls, ["remove_object", "delete_metadata", "commit"])
        self.db.delete.assert_called_once_with(self.file)
        self.db.commit.assert_called_once()
        remove_object.assert_called_once_with(self.file.storage_key)
        activity = self.db.add.call_args.args[0]
        self.assertIsInstance(activity, ActivityLog)
        self.assertEqual(activity.action, "file.permanently_deleted")

    @patch("app.api.routes.files.remove_stored_file")
    @patch("app.api.routes.files._owned_deleted_file")
    def test_storage_failure_preserves_recycle_bin_record(
        self, owned_file, remove_object
    ):
        owned_file.return_value = self.file
        remove_object.side_effect = OSError("Storage is unavailable")

        with self.assertRaises(OSError):
            permanently_delete_file(self.file.id, self.db, self.user)

        self.db.delete.assert_not_called()
        self.db.commit.assert_not_called()

    @patch("app.api.routes.files.remove_stored_file")
    @patch("app.api.routes.files._owned_deleted_file")
    def test_permanent_delete_removes_every_version_object(
        self, owned_file, remove_object
    ):
        owned_file.return_value = self.file
        old_version = SimpleNamespace(storage_key=f"{self.user.id}/{uuid4().hex}")
        current_version = SimpleNamespace(storage_key=self.file.storage_key)
        self.db.scalars.return_value.all.return_value = [old_version, current_version]

        permanently_delete_file(self.file.id, self.db, self.user)

        removed_keys = {call.args[0] for call in remove_object.call_args_list}
        self.assertEqual(
            removed_keys,
            {self.file.storage_key, old_version.storage_key},
        )
        self.assertEqual(remove_object.call_count, 2)
        self.db.delete.assert_called_once_with(self.file)
