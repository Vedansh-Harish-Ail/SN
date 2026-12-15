# Database Design (Neon PostgreSQL)

## Schema Overview

The schema is normalized to support multiple families in the future while serving one family initially.

### Tables

1. **`users`**
   - `id` (UUID PK), `clerk_user_id` (unique string, indexed), `email` (unique), `full_name`, `is_active`, `created_at`, `updated_at`.
2. **`families`**
   - `id` (UUID PK), `name`, `created_by` (FK -> `users.id`), `created_at`, `updated_at`.
3. **`family_members`**
   - `id` (UUID PK), `family_id` (FK -> `families.id`), `user_id` (FK -> `users.id`), `role` (`OWNER` | `MEMBER`), `joined_at`.
   - Unique constraint on `(family_id, user_id)`.
4. **`folders`**
   - `id` (UUID PK), `family_id` (FK -> `families.id`), `owner_id` (FK -> `users.id`), `parent_id` (nullable FK -> `folders.id`), `name`, `visibility` (`PRIVATE` | `FAMILY_SHARED`), `created_at`, `updated_at`.
5. **`documents`**
   - `id` (UUID PK), `family_id` (FK -> `families.id`), `owner_id` (FK -> `users.id`), `folder_id` (nullable FK -> `folders.id`), `original_filename`, `storage_object_key` (unique, non-guessable UUID path), `visibility` (`PRIVATE` | `FAMILY_SHARED`), `mime_type`, `file_size`, `created_at`, `updated_at`.
   - Designed so a future `document_shares(document_id, user_id, permission)` table can add selected-member sharing without altering `documents`.
6. **`activity_logs`**
   - `id` (UUID PK), `family_id` (FK -> `families.id`), `actor_user_id` (FK -> `users.id`), `document_id` (nullable FK -> `documents.id`), `action`, `details` (JSONB/JSON), `ip_address`, `created_at`.

## Row Level Security (RLS) Note

FastAPI connects to Neon using a single application connection pool and enforces authorization explicitly in the service/repository layer. PostgreSQL RLS is **not** claimed as active unless session-level `SET LOCAL app.current_user_id` is configured on every transaction with a non-superuser role. All authorization is strictly enforced and Pytest-verified in FastAPI.
