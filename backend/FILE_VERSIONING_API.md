# CloudVault File Versioning API

All version-management endpoints require a valid Bearer access token and are scoped to the authenticated owner of the file.

## Version history

- `GET /api/v1/files/{file_id}/versions` — list versions newest first.
- `POST /api/v1/files/{file_id}/versions` — upload a new version using multipart form field `file`.
- `GET /api/v1/files/{file_id}/versions/{version_id}/download` — download a specific historical version.
- `POST /api/v1/files/{file_id}/versions/{version_id}/restore` — restore a historical version as a new latest version.

The normal file upload endpoint creates version 1. Existing files are migrated into version 1 without copying their existing stored objects.

Each upload creates a new immutable version record and a new private storage object. The `files` row continues to expose the current version's metadata and storage key. Restoring an older version copies its bytes into a new private object and creates a new version number; it never overwrites or removes the source version.

The API exposes version number, size, MIME type, checksum, creator, and creation time. Internal storage keys are never returned.

## Deletion

Moving a file to the recycle bin preserves all of its versions. Permanently deleting a file removes every private object referenced by its version history before deleting the database record. If object removal fails, the file and its version metadata remain in the recycle bin so deletion can be retried.

## Validation

Run backend tests from the backend directory:

```powershell
python -m unittest discover -s tests -v
```

Apply the schema migration from the backend directory:

```powershell
alembic upgrade head
```
