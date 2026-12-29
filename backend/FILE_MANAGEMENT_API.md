# File management API

All file and folder endpoints require a valid Bearer access token.

## Files

- `GET /api/v1/files` — list active files in the root or a folder. Optional query parameter: `folder_id`.
- `POST /api/v1/files/upload` — multipart upload using the `file` field. Optional query parameter: `folder_id`.
- `GET /api/v1/files/{file_id}/download` — download an owned active file.
- `DELETE /api/v1/files/{file_id}` — move an owned file to the recycle bin (soft delete).
- `GET /api/v1/files/recycle-bin` — list the authenticated user's deleted files, newest deletions first.
- `POST /api/v1/files/{file_id}/restore` — restore an owned file from the recycle bin.
- `DELETE /api/v1/files/{file_id}/permanent` — permanently delete an owned file that is already in the recycle bin and remove its private stored object.

Restore and permanent-delete operations return HTTP 404 when the file is not in the authenticated user's recycle bin. Permanent deletion cannot be undone.

## Folders

- `GET /api/v1/folders` — list root folders. Optional query parameter: `parent_id`.
- `POST /api/v1/folders` — create a folder with JSON `{ "name": "Documents", "parent_id": null }`.

## Storage

- `GET /api/v1/storage/usage` — return the authenticated user's active file count and used bytes.

## Private storage

File contents are streamed into the configured `STORAGE_ROOT` using generated owner-scoped storage keys. Original filenames are retained only as metadata. The storage directory must not be exposed by the web server. Upload size is limited by `MAX_UPLOAD_SIZE`.

Run backend tests from the backend directory:

```powershell
python -m unittest discover -s tests -v
```
