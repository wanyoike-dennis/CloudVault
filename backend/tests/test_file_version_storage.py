import hashlib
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
        content = b"version one"
        original_key, _, _ = save_upload(owner_id, io.BytesIO(content))

        copied_key, copied_size, copied_checksum = copy_stored_file(
            owner_id, original_key
        )

        self.assertNotEqual(copied_key, original_key)
        self.assertEqual(get_storage_path(copied_key).read_bytes(), content)
        self.assertEqual(get_storage_path(original_key).read_bytes(), content)
        self.assertEqual(copied_size, len(content))
        self.assertEqual(copied_checksum, hashlib.sha256(content).hexdigest())


if __name__ == "__main__":
    unittest.main()
