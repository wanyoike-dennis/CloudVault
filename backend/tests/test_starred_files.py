from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock
from uuid import uuid4

from fastapi import HTTPException

from app.api.routes.starred import list_starred_files, star_file, unstar_file
from app.models import ActivityLog, StarredFile


class StarredFileRouteTests(TestCase):
    def setUp(self):
        self.user = SimpleNamespace(id=uuid4())
        self.file = SimpleNamespace(
            id=uuid4(),
            owner_id=self.user.id,
            original_name="notes.pdf",
            deleted_at=None,
        )
        self.db = MagicMock()

    def test_star_file_creates_a_user_scoped_star_record(self):
        self.db.scalar.side_effect = [self.file, None]

        result = star_file(self.file.id, self.db, self.user)

        self.assertIs(result, self.file)
        self.assertIsInstance(self.db.add.call_args_list[0].args[0], StarredFile)
        self.assertIsInstance(self.db.add.call_args_list[1].args[0], ActivityLog)
        self.db.commit.assert_called_once()

    def test_star_file_rejects_files_not_owned_by_the_user(self):
        self.db.scalar.return_value = None

        with self.assertRaises(HTTPException) as error:
            star_file(uuid4(), self.db, self.user)

        self.assertEqual(error.exception.status_code, 404)
        self.db.add.assert_not_called()

    def test_list_starred_files_returns_only_active_owned_files(self):
        expected = [self.file]
        self.db.scalars.return_value.all.return_value = expected

        result = list_starred_files(self.db, self.user)

        self.assertEqual(result, expected)

    def test_unstar_removes_the_matching_user_star(self):
        starred = SimpleNamespace(file_id=self.file.id, user_id=self.user.id)
        self.db.scalar.return_value = starred

        result = unstar_file(self.file.id, self.db, self.user)

        self.assertIsNone(result)
        self.db.delete.assert_called_once_with(starred)
        self.db.commit.assert_called_once()

    def test_unstar_returns_not_found_when_no_matching_star_exists(self):
        self.db.scalar.return_value = None

        with self.assertRaises(HTTPException) as error:
            unstar_file(uuid4(), self.db, self.user)

        self.assertEqual(error.exception.status_code, 404)
        self.db.commit.assert_not_called()


if __name__ == "__main__":
    import unittest
    unittest.main()
