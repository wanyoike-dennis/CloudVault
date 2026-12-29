import hashlib
import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from app.services.file_storage import (
    UploadTooLargeError,
    get_storage_path,
    remove_stored_file,
    save_upload,
)


class FileStorageTests(unittest.TestCase):
    def setUp(self):
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary_directory.name)
        self.root_patch = patch(
            "app.services.file_storage.storage_root",
            return_value=self.root,
        )
        self.root_patch.start()
        self.addCleanup(self.root_patch.stop)
        self.addCleanup(self.temporary_directory.cleanup)

    def test_save_upload_streams_bytes_and_returns_sha256(self):
        owner_id = uuid4()
        content = b"CloudVault private file content"

        storage_key, size, checksum = save_upload(owner_id, io.BytesIO(content))

        stored_path = get_storage_path(storage_key)
        self.assertEqual(stored_path.read_bytes(), content)
        self.assertEqual(size, len(content))
        self.assertEqual(checksum, hashlib.sha256(content).hexdigest())
        self.assertEqual(Path(storage_key).parts[0], str(owner_id))

    def test_upload_over_limit_is_removed(self):
        with patch("app.services.file_storage.settings.max_upload_size", 4):
            with self.assertRaises(UploadTooLargeError):
                save_upload(uuid4(), io.BytesIO(b"this is too large"))

        self.assertEqual([path for path in self.root.rglob("*") if path.is_file()], [])

    def test_storage_key_cannot_escape_storage_root(self):
        with self.assertRaises(ValueError):
            get_storage_path("../outside/file")

    def test_remove_stored_file_deletes_only_the_stored_object(self):
        storage_key, _, _ = save_upload(uuid4(), io.BytesIO(b"delete me"))
        stored_path = get_storage_path(storage_key)

        remove_stored_file(storage_key)
        remove_stored_file(storage_key)

        self.assertFalse(stored_path.exists())

    def test_remove_stored_file_rejects_unsafe_storage_key(self):
        with self.assertRaises(ValueError):
            remove_stored_file("../outside/file")


if __name__ == "__main__":
    unittest.main()
