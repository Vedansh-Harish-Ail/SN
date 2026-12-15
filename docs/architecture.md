# System Architecture

## Overview

```text
React PWA (Vite + Tailwind + Service Worker + IndexedDB)
   │  HTTPS + Authorization: Bearer <Clerk_JWT>
   ▼
FastAPI Backend (Python 3.12 + SQLAlchemy 2.x + Alembic)
   ├──► Clerk (JWKS RS256 JWT Verification + Invitations API)
   ├──► Neon PostgreSQL
   │       • Document metadata & original filenames
   │       • Ownership & family permissions
   │       • Folders & activity logs
   └──► Backblaze B2 (Private Bucket via S3-Compatible API + boto3)
           • Actual PDF/image/document files (UUID object keys)
           • Short-lived presigned URLs after authorization
```

## Component Responsibilities

- **React PWA (`frontend/`):** UI, Clerk login flow, PWA installability, offline app shell, and IndexedDB document cache. Never holds Backblaze B2 or database credentials.
- **FastAPI (`backend/`):** Verifies Clerk JWTs, enforces family membership and document visibility (`PRIVATE` vs. `FAMILY_SHARED`), validates file MIME types/magic bytes/sizes, logs actions, and issues short-lived B2 presigned URLs.
- **Neon PostgreSQL:** Normalized relational metadata store. Never stores binary file payloads.
- **Backblaze B2:** Primary and sole cloud object store for PDFs, images, and certificates using random UUID keys (`families/{family_id}/docs/{uuid}{ext}`).

## Modular Storage Service Design

All Backblaze B2 / S3-compatible calls are isolated inside a single dedicated service module (`backend/app/services/b2_storage.py`, replacing `r2_storage.py`), exposing a clean `StorageService` interface (`generate_object_key`, `upload_bytes`, `create_presigned_download_url`, `delete_object`). Routes and business logic depend only on this abstraction, so future migration to another S3-compatible provider requires changing only this module and environment configuration.
