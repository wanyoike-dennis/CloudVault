from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock, patch
from uuid import uuid4

from fastapi import HTTPException

from app.api.routes.shares import (
    _active_share,
    _hash_token,
    create_file_share,
    revoke_file_share,
)
from app.schemas.share import ShareCreateRequest
from app.models import ActivityLog, FileShare


class ShareTokenTests(TestCase):
    def test_token_hash_is_sha256_hex_and_does_not_equal_raw_token(self):
        token = "a-long-random-share-token-value"
        digest = _hash_token(token)

        self.assertEqual(len(digest), 64)
        self.assertNotEqual(digest, token)
        self.assertEqual(digest, _hash_token(token))

    def test_revoked_share_is_not_accessible(self):
        share = SimpleNamespace(
            token_hash=_hash_token("a-valid-long-share-token"),
            revoked_at=datetime.now(timezone.utc),
            expires_at=None,
            file_id=uuid4(),
        )
        db = MagicMock()
        db.scalar.return_value = share

        with self.assertRaises(HTTPException) as error:
            _active_share(db, "a-valid-long-share-token")

        self.assertEqual(error.exception.status_code, 404)
        self.assertEqual(db.scalar.call_count, 1)

    def test_expired_share_is_not_accessible(self):
        share = SimpleNamespace(
            token_hash=_hash_token("a-valid-long-share-token"),
            revoked_at=None,
            expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
            file_id=uuid4(),
        )
        db = MagicMock()
        db.scalar.return_value = share

        with self.assertRaises(HTTPException) as error:
            _active_share(db, "a-valid-long-share-token")

        self.assertEqual(error.exception.status_code, 404)
        self.assertEqual(db.scalar.call_count, 1)

    def test_unknown_token_is_not_accessible(self):
        db = MagicMock()
        db.scalar.return_value = None

        with self.assertRaises(HTTPException) as error:
            _active_share(db, "a-valid-long-share-token")

        self.assertEqual(error.exception.status_code, 404)

    @patch("app.api.routes.shares._owned_active_file")
    @patch("app.api.routes.shares.settings")
    def test_create_share_stores_only_hash_and_returns_link(self, settings, owned_file):
        user = SimpleNamespace(id=uuid4())
        stored_file = SimpleNamespace(id=uuid4())
        owned_file.return_value = stored_file
        settings.frontend_base_url = "http://localhost:5173/"
        db = MagicMock()
        def assign_database_defaults():
            share = db.add.call_args.args[0]
            share.id = uuid4()
        db.flush.side_effect = assign_database_defaults
        db.refresh.side_effect = lambda share: setattr(
            share, "created_at", datetime.now(timezone.utc)
        )

        result = create_file_share(stored_file.id, ShareCreateRequest(), db, user)

        share = db.add.call_args_list[0].args[0]
        self.assertIsInstance(share, FileShare)
        self.assertEqual(share.permission, "view")
        self.assertEqual(len(share.token_hash), 64)
        self.assertNotIn(share.token_hash, result.share_url)
        self.assertTrue(result.share_url.startswith("http://localhost:5173/share/"))
        self.assertEqual(db.commit.call_count, 1)
        self.assertEqual(db.add.call_args_list[1].args[0].action, "file.share_created")

    @patch("app.api.routes.shares._owned_active_file")
    def test_create_share_rejects_expiration_without_timezone(self, owned_file):
        user = SimpleNamespace(id=uuid4())
        stored_file = SimpleNamespace(id=uuid4())
        owned_file.return_value = stored_file
        db = MagicMock()
        naive_expiry = datetime.now() + timedelta(days=1)

        with self.assertRaises(HTTPException) as error:
            create_file_share(
                stored_file.id,
                ShareCreateRequest(expires_at=naive_expiry),
                db,
                user,
            )

        self.assertEqual(error.exception.status_code, 422)
        db.add.assert_not_called()

    @patch("app.api.routes.shares._owned_active_file")
    def test_revoke_share_sets_revocation_timestamp(self, owned_file):
        user = SimpleNamespace(id=uuid4())
        file_id, share_id = uuid4(), uuid4()
        owned_file.return_value = SimpleNamespace(id=file_id)
        share = SimpleNamespace(id=share_id, revoked_at=None)
        db = MagicMock()
        db.scalar.return_value = share

        result = revoke_file_share(file_id, share_id, db, user)

        self.assertIs(result, share)
        self.assertIsNotNone(share.revoked_at)
        self.assertEqual(db.commit.call_count, 1)
        self.assertEqual(db.add.call_args.args[0].action, "file.share_revoked")
        self.assertIsInstance(db.add.call_args.args[0], ActivityLog)
