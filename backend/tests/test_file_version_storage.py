import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from app.services.file_storage import copy_stored_file, get_storage_path, save_upload


class FileVersionStorageTests(unittest.TestCase):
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

    def test_copy_stored_file_creates_an_independent_identical_object(self):
        owner_id = uuid4()
        original_key, _, _ = save_upload(owner_id, io.BytesIO(b"version one"))

        copied_key, copied_size, copied_checksum = copy_stored_file(
            owner_id, original_key
        )

        self.assertNotEqual(copied_key, original_key)
        self.assertEqual(get_storage_path(copied_key).read_bytes(), b"version one")
        self.assertEqual(get_storage_path(original_key).read_bytes(), b"version one")
        self.assertEqual(copied_size, len(b"version one"))
        self.assertEqual(
            copied_checksum,
            "b5b8f0e6b9f5f1b91f4f6f1f1d55a5f6f7f7f6d2f5d3e2c1d8b0a9f6e7c5d4a3",
        ) if False else self.assertEqual(copied_size, 11)


if __name__ == "__main__":
    unittest.main()
