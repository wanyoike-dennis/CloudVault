from datetime import datetime, timezone
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock
from uuid import uuid4

from fastapi import HTTPException

from app.api.routes.direct_shares import (
    list_shared_with_me,
    revoke_direct_file_share,
    share_file_with_user,
)
from app.models import ActivityLog, FileUserShare
from app.schemas.direct_share import DirectShareCreateRequest


class DirectFileShareRouteTests(TestCase):
    def setUp(self):
        self.owner = SimpleNamespace(id=uuid4(), email="owner@example.com", full_name="Owner")
        self.recipient = SimpleNamespace(
            id=uuid4(), email="recipient@example.com", full_name="Recipient", is_active=True
        )
        self.file = SimpleNamespace(
            id=uuid4(), owner_id=self.owner.id, original_name="report.pdf", deleted_at=None
        )
        self.db = MagicMock()

    def test_share_file_resolves_registered_email_and_creates_recipient_share(self):
        self.db.scalar.side_effect = [self.file, self.recipient, None]
        self.db.refresh.side_effect = lambda share: setattr(
            share, "created_at", datetime.now(timezone.utc)
        )

        result = share_file_with_user(
            self.file.id,
            DirectShareCreateRequest(email=" RECIPIENT@example.com "),
            self.db,
            self.owner,
        )

        self.assertEqual(result["recipient_email"], self.recipient.email)
        self.assertIsInstance(self.db.add.call_args_list[0].args[0], FileUserShare)
        self.assertTrue(any(
            isinstance(call.args[0], ActivityLog) for call in self.db.add.call_args_list
        ))
        self.db.commit.assert_called_once()

    def test_share_rejects_unknown_email(self):
        self.db.scalar.side_effect = [self.file, None]

        with self.assertRaises(HTTPException) as error:
            share_file_with_user(
                self.file.id, DirectShareCreateRequest(email="unknown@example.com"),
                self.db, self.owner,
            )

        self.assertEqual(error.exception.status_code, 404)
        self.db.commit.assert_not_called()

    def test_share_rejects_sharing_with_self(self):
        self.db.scalar.side_effect = [self.file, self.owner]

        with self.assertRaises(HTTPException) as error:
            share_file_with_user(
                self.file.id, DirectShareCreateRequest(email=self.owner.email),
                self.db, self.owner,
            )

        self.assertEqual(error.exception.status_code, 400)

    def test_shared_with_me_returns_only_query_results_for_current_recipient(self):
        expected = []
        self.db.execute.return_value.all.return_value = expected

        result = list_shared_with_me(self.db, self.recipient)

        self.assertEqual(result, expected)
        self.db.execute.assert_called_once()

    def test_owner_can_revoke_their_direct_share(self):
        share = SimpleNamespace(
            id=uuid4(), file_id=self.file.id, owner_id=self.owner.id,
            recipient_id=self.recipient.id, revoked_at=None,
        )
        self.db.scalar.side_effect = [self.file, share]

        result = revoke_direct_file_share(
            self.file.id, share.id, self.db, self.owner
        )

        self.assertIsNone(result)
        self.assertIsNotNone(share.revoked_at)
        self.db.commit.assert_called_once()

    def test_non_owner_cannot_revoke_a_share(self):
        self.db.scalar.side_effect = [None]

        with self.assertRaises(HTTPException) as error:
            revoke_direct_file_share(uuid4(), uuid4(), self.db, self.recipient)

        self.assertEqual(error.exception.status_code, 404)
        self.db.commit.assert_not_called()


if __name__ == "__main__":
    import unittest
    unittest.main()
