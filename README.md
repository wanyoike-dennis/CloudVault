# CloudVault

CloudVault is a secure web application for storing, organizing, managing, and sharing files. The project is being built incrementally, following the development plan agreed at the start of implementation.

> **Development rule:** This plan is the project's source of truth. Continue the current phase in the agreed order. Do not replace the architecture, introduce unrelated features, or move later-phase work forward without explicitly agreeing to a change first.

## Agreed technology stack

| Area | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend API | Python, FastAPI |
| ORM | SQLAlchemy |
| Database | PostgreSQL |
| Database migrations | Alembic |
| Initial file storage | Private local filesystem |
| Future storage option | S3-compatible object storage, behind a storage abstraction |
| Source control | GitHub |

The initial storage implementation uses a private local filesystem. File bytes are not stored in PostgreSQL and must not be exposed through a public static directory. PostgreSQL stores file metadata and relationships. The storage design should allow a future S3-compatible implementation without changing the user-facing file-management workflow.

## Agreed database architecture

The initial relational model consists of these six core tables:

| Table | Responsibility |
| --- | --- |
| `users` | User accounts and authentication identity |
| `folders` | Folder records, including nested folders |
| `files` | File metadata and references to private stored objects |
| `file_shares` | File-sharing permissions and share records |
| `starred_files` | Files a user has starred |
| `activity_logs` | Records of important user and file actions |

Keep actual file contents in private storage. Store metadata, ownership, relationships, checksums, and internal storage references in PostgreSQL.

## Agreed security and storage rules

- Hash passwords with **Argon2**.
- Use **JWT** for authenticated API access.
- Protect private endpoints and derive the current user from the validated authentication context.
- Enforce ownership and authorization on the backend for every user-scoped file and folder operation. Never rely on frontend checks alone.
- Use generated internal storage identifiers/private storage keys. Never use a user-supplied filename as a filesystem path.
- Keep uploaded file contents outside the public web root.
- Validate storage keys and paths to prevent path traversal.
- Keep sharing tokens hashed at rest; sharing links must be revocable and may have an optional expiry.
- Keep database metadata and physical file storage responsibilities separate.
- Do not commit `.env` files, passwords, JWT secrets, or other credentials.

## Agreed development plan and order

Work through these phases in order. A later phase does not replace or expand the scope of the phase currently being implemented.

### Phase 1 — Foundation

- [x] Establish the React, TypeScript, Vite, and Tailwind frontend.
- [x] Establish the FastAPI backend.
- [x] Establish the PostgreSQL/SQLAlchemy database layer and Alembic migrations.
- [x] Establish private local file storage as the initial storage implementation.
- [x] Establish the GitHub repository and development workflow.

### Phase 2 — Database architecture

- [x] Establish the six core tables: `users`, `folders`, `files`, `file_shares`, `starred_files`, and `activity_logs`.
- [x] Support nested folders through parent-folder relationships.
- [x] Keep file metadata in PostgreSQL and file bytes in private storage.

### Phase 3 — Authentication and security

- [x] Implement password hashing with Argon2.
- [x] Implement JWT-based authentication.
- [x] Protect authenticated endpoints.
- [x] Enforce authenticated-user ownership and access checks in backend operations.

### Phase 4 — File management **(completed)**

Complete and test the core file workflow before starting sharing or versioning:

- [x] Secure file and folder API foundations.
- [x] File upload and download.
- [x] Folder creation, listing, and nested-folder navigation support.
- [x] File metadata and storage-usage reporting.
- [x] Soft deletion.
- [x] Recycle-bin listing.
- [x] Restore deleted files.
- [x] Verify permanent deletion end to end, including database metadata and the corresponding private stored object.
- [x] Complete frontend integration for file and folder management, including the recycle-bin workflow.
- [x] Run backend tests and manually verify the relevant API workflows through the API documentation interface.
- [x] Confirm ownership isolation, error handling, and storage consistency across the complete workflow.

The checklist records the current implementation direction, not permission to skip testing. Mark work complete only after it has been implemented and verified.

### Phase 5 — Sharing and collaboration **(completed)**

Start this phase only after Phase 4 is complete and verified:

- [x] Create secure file-sharing links.
- [x] Support read permissions.
- [x] Allow sharing links to be revoked.
- [x] Support optional link expiry.
- [x] Store sharing tokens as hashes and validate access securely.

### Phase 6 — File versioning **(completed)**

- [x] Preserve the initial upload as version 1 and migrate existing files into version history.
- [x] Upload new versions while retaining previous file contents.
- [x] List and download historical versions.
- [x] Restore an older version as a new latest version without overwriting history.
- [x] Enforce file ownership for every version operation and record version activity.
- [x] Remove all stored version objects when a file is permanently deleted.

## GitHub and implementation workflow

Follow this workflow for project changes:

1. Keep `main` stable. Do not push experimental or unfinished work directly to `main`.
2. Create a focused feature or documentation branch from the appropriate base branch.
3. Keep related backend and frontend changes coordinated.
4. Make focused commits with clear messages.
5. Open a pull request targeting `main`, and describe the change and the tests performed.
6. Review and merge changes in dependency order. Do not merge a dependent branch before its prerequisite changes.
7. Pull the merged changes locally and run the application and relevant tests in the local VS Code environment.
8. Treat implementation as complete only after local verification.

## Scope control

- The phase order above is deliberate: **Foundation → Database architecture → Authentication/security → File management → Sharing/collaboration → File versioning**.
- The six agreed implementation phases are complete. Do not add a new phase or expand project scope without explicitly agreeing on the next milestone first.
- Do not introduce a replacement database, backend framework, frontend framework, or storage provider as an unapproved redesign.
- Do not add unrelated features or alter agreed requirements just because they appear convenient during implementation.
- If a genuine technical issue requires changing an agreed decision, explain the issue and obtain approval before changing the plan or implementation direction.
- Update this README's checkboxes only when the corresponding work has actually been completed and verified.

---

This README is the working reference for the agreed CloudVault development plan. Keep it aligned with the approved plan; do not silently rewrite the roadmap.
