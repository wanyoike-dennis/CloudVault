# CloudVault File Sharing API

All owner-management endpoints require a valid Bearer access token. Public recipient endpoints use the unguessable share token and do not require an account.

## Create a share link

`POST /api/v1/files/{file_id}/shares`

Optional JSON body:

```json
{
  "expires_at": "2027-01-05T12:00:00Z"
}
```

Omit the body or `expires_at` for a link with no expiry. Expiration timestamps must include a timezone and be in the future.

The response contains a `share_url`. The raw token is returned only in this creation response; the database stores its SHA-256 hash.

All links grant `view` permission only.

## List links for a file

`GET /api/v1/files/{file_id}/shares`

Returns link metadata, including expiry and revocation status. It does not return the raw token.

## Revoke a link

`DELETE /api/v1/files/{file_id}/shares/{share_id}`

Revocation is idempotent. Once revoked, the public link returns 404.

## Public recipient access

- `GET /api/v1/shares/{token}` returns safe file metadata.
- `GET /api/v1/shares/{token}/download` downloads the shared file.

Unknown, expired, revoked, non-view, and deleted-file links return 404. Moving a file to the recycle bin disables its share links until the file is restored; permanent deletion removes the file and its share records.

## Frontend URL configuration

Set `FRONTEND_BASE_URL` in the backend environment to the public frontend origin. The default is `http://localhost:5173`.
