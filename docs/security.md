# Security Architecture & Threat Model

## Core Controls

1. **Authentication:** Clerk Invite-only mode prevents public sign-ups. FastAPI verifies RS256 JWTs against Clerk's JWKS endpoint, checking signature, expiration (`exp`), and issuer (`iss`).
2. **Authorization:** Every protected endpoint checks:
   - Authenticated user exists and is active.
   - User is a member of the target `family_id` in `family_members`.
   - For `PRIVATE` documents, `document.owner_id == current_user.id`.
   - For `FAMILY_SHARED` documents, `current_user` belongs to `document.family_id`.
   - Only `OWNER` can invite new family members.
3. **Private Backblaze B2 Storage:**
   - Bucket is strictly **Private** (no public bucket access).
   - Object keys use random UUIDs (`families/{family_id}/docs/{uuid}{ext}`); original filenames stay in PostgreSQL.
   - Short-lived presigned URLs (120 seconds default) are generated only after backend authorization passes.
   - Backend-only Application Key scoped to the single bucket (`B2_KEY_ID`, `B2_APPLICATION_KEY`).
4. **File Versioning, Safe Deletion & Lifecycle Rules:**
   - Backblaze B2 buckets retain hidden file versions by default unless lifecycle rules purge them.
   - Do **not** configure aggressive auto-delete lifecycle rules without explicit approval, so accidentally deleted family documents remain recoverable if needed.
   - Database backups (Neon / `pg_dump`) and document backups (B2 versioning / replication) are managed as separate concerns.
5. **Upload Validation:** Enforces max file size (25 MB default), allowlisted MIME types (PDF, PNG, JPEG, WebP), and magic-byte header verification. Handles upload failures cleanly without leaving orphaned metadata in PostgreSQL.
6. **HTTP & API Hardening:** Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store`), strict CORS origin, and per-IP rate limiting.
7. **Offline Storage Trade-off:** Documents explicitly saved in IndexedDB for offline access stay on that device's browser storage until manually removed, even if online access is later revoked.
