from datetime import datetime, timezone
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock, patch

from fastapi import HTTPException
from uuid import uuid4

from app.api.routes.bulk_files import (
    BulkFileRequest,
    BulkMoveRequest,
    bulk_delete_files,
    bulk_move_files,
    bulk_permanently_delete_files,
    bulk_restore_files,
)
from app.models import ActivityLog


class BulkFileRouteTests(TestCase):
    def setUp(self):
        self.user = SimpleNamespace(id=uuid4())
        self.file = SimpleNamespace(
            id=uuid4(),
            owner_id=self.user.id,
            folder_id=None,
            original_name="report.pdf",
            storage_key=f"{self.user.id}/{uuid4().hex}",
            deleted_at=None,
        )
        self.db = MagicMock()

    @patch("app.api.routes.bulk_files._get_files")
    def test_bulk_move_updates_folder_and_records_activity(self, get_files):
        destination_id = uuid4()
        get_files.return_value = [self.file]
        self.db.scalar.return_value = SimpleNamespace(id=destination_id, owner_id=self.user.id, parent_id=None)

        result = bulk_move_files(
            BulkMoveRequest(file_ids=[self.file.id], destination_folder_id=destination_id),
            self.db,
            self.user,
        )

        self.assertEqual(result, {"updated_count": 1, "files_moved": 1, "folders_moved": 0})
        self.assertEqual(self.file.folder_id, destination_id)
        self.db.commit.assert_called_once()
        activity = self.db.add.call_args.args[0]
        self.assertIsInstance(activity, ActivityLog)
        self.assertEqual(activity.action, "file.moved")

    @patch("app.api.routes.bulk_files._get_folders")
    def test_bulk_move_updates_selected_folder_parent(self, get_folders):
        folder_id = uuid4()
        folder = SimpleNamespace(
            id=folder_id,
            owner_id=self.user.id,
            parent_id=None,
            name="Archive",
        )
        get_folders.return_value = [folder]
        destination_id = uuid4()
        self.db.scalar.side_effect = [SimpleNamespace(id=destination_id, parent_id=None), None]

        result = bulk_move_files(
            BulkMoveRequest(folder_ids=[folder_id], destination_folder_id=destination_id),
            self.db,
            self.user,
        )

        self.assertEqual(result, {"updated_count": 1, "files_moved": 0, "folders_moved": 1})
        self.assertEqual(folder.parent_id, destination_id)
        self.assertEqual(self.db.add.call_args.args[0].action, "folder.moved")
        self.db.commit.assert_called_once()

    @patch("app.api.routes.bulk_files._get_folders")
    def test_bulk_move_rejects_moving_folder_into_itself(self, get_folders):
        folder_id = uuid4()
        folder = SimpleNamespace(
            id=folder_id,
            owner_id=self.user.id,
            parent_id=None,
            name="Archive",
        )
        get_folders.return_value = [folder]
        self.db.scalar.return_value = folder

        with self.assertRaises(HTTPException) as error:
            bulk_move_files(
                BulkMoveRequest(folder_ids=[folder_id], destination_folder_id=folder_id),
                self.db,
                self.user,
            )

        self.assertEqual(error.exception.status_code, 409)
        self.db.commit.assert_not_called()

    @patch("app.api.routes.bulk_files._get_files")
    def test_bulk_delete_moves_every_selected_file_to_recycle_bin(self, get_files):
        get_files.return_value = [self.file]
        result = bulk_delete_files(BulkFileRequest(file_ids=[self.file.id]), self.db, self.user)

        self.assertEqual(result, {"updated_count": 1})
        self.assertIsInstance(self.file.deleted_at, datetime)
        self.assertEqual(self.file.deleted_at.tzinfo, timezone.utc)
        self.db.commit.assert_called_once()
        self.assertEqual(self.db.add.call_args.args[0].action, "file.deleted")

    @patch("app.api.routes.bulk_files._get_files")
    def test_bulk_restore_clears_deleted_timestamp(self, get_files):
        self.file.deleted_at = datetime.now(timezone.utc)
        get_files.return_value = [self.file]

        result = bulk_restore_files(
            BulkFileRequest(file_ids=[self.file.id]), self.db, self.user
        )

        self.assertEqual(result, {"updated_count": 1})
        self.assertIsNone(self.file.deleted_at)
        self.db.commit.assert_called_once()
        self.assertEqual(self.db.add.call_args.args[0].action, "file.restored")

    @patch("app.api.routes.bulk_files.remove_stored_file")
    @patch("app.api.routes.bulk_files._get_files")
    def test_bulk_permanent_delete_removes_all_version_objects(
        self, get_files, remove_object
    ):
        self.file.deleted_at = datetime.now(timezone.utc)
        old_version = SimpleNamespace(storage_key=f"{self.user.id}/{uuid4().hex}")
        get_files.return_value = [self.file]
        self.db.scalars.return_value.all.return_value = [old_version]

        result = bulk_permanently_delete_files(
            BulkFileRequest(file_ids=[self.file.id]), self.db, self.user
        )

        self.assertEqual(result, {"deleted_count": 1})
        self.assertEqual(
            {call.args[0] for call in remove_object.call_args_list},
            {self.file.storage_key, old_version.storage_key},
        )
        self.db.delete.assert_called_once_with(self.file)
        self.db.commit.assert_called_once()
        self.assertEqual(self.db.add.call_args.args[0].action, "file.permanently_deleted")
