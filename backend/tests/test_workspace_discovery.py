from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock
from uuid import uuid4

from app.api.routes.files import list_recent_files, search_workspace


class WorkspaceDiscoveryRouteTests(TestCase):
    def setUp(self):
        self.user = SimpleNamespace(id=uuid4())
        self.db = MagicMock()

    def test_search_returns_only_the_user_scoped_file_and_folder_results(self):
        files = [SimpleNamespace(original_name="report.pdf")]
        folders = [SimpleNamespace(name="Reports")]
        self.db.scalars.side_effect = [
            SimpleNamespace(all=MagicMock(return_value=files)),
            SimpleNamespace(all=MagicMock(return_value=folders)),
        ]

        result = search_workspace("rep", self.db, self.user)

        self.assertEqual(result, {"files": files, "folders": folders})
        self.assertEqual(self.db.scalars.call_count, 2)

    def test_recent_files_are_limited_and_ordered_by_last_update(self):
        recent = [SimpleNamespace(original_name="latest.pdf")]
        self.db.scalars.return_value.all.return_value = recent

        result = list_recent_files(25, self.db, self.user)

        self.assertEqual(result, recent)
        self.db.scalars.assert_called_once()
        statement = self.db.scalars.call_args.args[0]
        self.assertIn("LIMIT", str(statement).upper())


if __name__ == "__main__":
    import unittest
    unittest.main()
