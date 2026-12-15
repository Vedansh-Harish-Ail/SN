# Setup Guide

## 1. Cloud Accounts Needed

1. **Neon PostgreSQL (Production) / Local PostgreSQL (Dev):** Copy the `postgresql+psycopg://...` connection string.
2. **Clerk:** Create an application, set **User & Authentication -> Restrictions** to **Restricted (Invite-only)**, and copy `VITE_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_JWKS_URL`, and `CLERK_ISSUER`.
3. **Backblaze B2 (Private Storage):**
   - Create one private bucket (e.g., `swami-nilaya-vault`, **Files in Bucket are: Private**).
   - Note your bucket's **Endpoint** (e.g., `https://s3.us-west-004.backblazeb2.com`) and **Region** (e.g., `us-west-004`).
   - Configure **Bucket Settings -> CORS Rules** to allow `GET`, `PUT`, `HEAD` from your frontend origin (`http://localhost:5173` in dev).
   - Create an **Application Key** restricted to `swami-nilaya-vault` with **Read and Write** capabilities, and copy `B2_KEY_ID` and `B2_APPLICATION_KEY`.
   - Review **Lifecycle Settings** carefully and avoid automatic deletion of recoverable versions without approval.

## 2. Backend Local Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy ..\.env.example .env
# Edit .env with your PostgreSQL, Clerk, and Backblaze B2 credentials
alembic upgrade head
uvicorn app.main:app --reload
```

## 3. Running Security & Backend Tests

```powershell
cd backend
.\.venv\Scripts\pytest -v
```

## 4. Frontend Local Setup

```powershell
cd frontend
npm install
copy ..\.env.example .env
# Set VITE_API_BASE_URL and VITE_CLERK_PUBLISHABLE_KEY
npm run dev
```
