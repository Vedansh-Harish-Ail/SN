# API Documentation (v1)

Base URL: `/api/v1` (All protected endpoints require `Authorization: Bearer <clerk_jwt>`).

## Health
- `GET /health` — Public liveness check (no sensitive data).

## Family & Invitations
- `POST /families` — Create a family (bootstraps the creator as `OWNER`).
- `GET /families/me` — Get the current user's family and role.
- `GET /families/me/members` — List family members.
- `POST /families/me/invitations` — (`OWNER` only) Send an invite via Clerk Invitations API.

## Folders
- `GET /folders` — List accessible folders (`PRIVATE` owned + `FAMILY_SHARED` in family).
- `POST /folders` — Create a folder (`PRIVATE` or `FAMILY_SHARED`).
- `DELETE /folders/{folder_id}` — Delete an owned folder.

## Documents
- `GET /documents` — List accessible documents (supports `visibility` and `folder_id` filters).
- `POST /documents/upload` — Validate file (MIME, magic bytes, size), upload to Backblaze B2, and record metadata in PostgreSQL.
- `GET /documents/{document_id}/download-url` — Authorize access and return a short-lived Backblaze B2 presigned download URL.
- `PATCH /documents/{document_id}` — Rename, move folder, or toggle visibility (`PRIVATE` <-> `FAMILY_SHARED`, owner only).
- `DELETE /documents/{document_id}` — Delete document from Backblaze B2 and PostgreSQL (owner only).

## Activity Logs
- `GET /activity` — List recent family/user document activity logs.
