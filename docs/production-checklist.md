# Production Configuration Checklist (Swami Nilaya)

*(Use placeholders until your final domains and Neon database are ready.)*

## 1. Environment Variable Separation

| File / Target | Purpose | Secrets Allowed? |
| :--- | :--- | :--- |
| `backend/.env` | Local development only (ignored by Git) | Local dev keys only |
| `frontend/.env` | Local development only (ignored by Git) | Public `VITE_*` keys only |
| `backend/.env.production.example` | Reference template for backend host env vars | **Placeholders only** |
| `frontend/.env.production.example` | Reference template for frontend host env vars | **Placeholders only** |

## 2. Clerk Production Setup

1. **Activate Production Instance:** In Clerk Dashboard, switch from **Development** to **Production** (top environment switcher).
2. **Configure Real Domain:** Under **Domains**, set your production frontend domain (`https://<YOUR_FRONTEND_DOMAIN>`) and follow Clerk's DNS CNAME instructions if using a custom domain.
3. **Allowed Redirect URLs:** Under **Paths** / **Redirect URLs**, allow `https://<YOUR_FRONTEND_DOMAIN>/*` and `afterSignOutUrl: /`.
4. **Verify Invite-Only Restricted Mode:** Go to **User & authentication → Restrictions** and confirm **Sign-up mode = Restricted (Invite-only)** is enabled on the **Production** instance (settings do not auto-copy from Development).
5. **Copy Production Keys:**
   - `CLERK_SECRET_KEY=sk_live_...` (Backend only)
   - `CLERK_PUBLISHABLE_KEY=pk_live_...` and `VITE_CLERK_PUBLISHABLE_KEY=pk_live_...`
   - `CLERK_ISSUER=https://<YOUR_CLERK_PRODUCTION_DOMAIN>`
   - `CLERK_JWKS_URL=https://<YOUR_CLERK_PRODUCTION_DOMAIN>/.well-known/jwks.json`
   - `CLERK_ALLOWED_AUDIENCE` (leave empty unless you configure a custom JWT template `aud` claim).

## 3. Production URLs & Reverse-Proxy Startup

- **Frontend HTTPS URL:** `https://<YOUR_FRONTEND_DOMAIN>`
- **Backend HTTPS URL:** `https://<YOUR_BACKEND_DOMAIN>`
- **Frontend API Base URL (`VITE_API_BASE_URL`):** `https://<YOUR_BACKEND_DOMAIN>/api/v1`
- **Backend CORS (`FRONTEND_ORIGIN`):** `https://<YOUR_FRONTEND_DOMAIN>`
- **Backend Start Command (with reverse-proxy HTTPS detection for HSTS):**
  ```bash
  uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"
  ```

## 4. Backblaze B2 Production CORS

In Backblaze B2 → `<YOUR_B2_BUCKET_NAME>` → **CORS Rules**, replace `http://localhost:5173` with `https://<YOUR_FRONTEND_DOMAIN>` (S3 Compatible API, `GET`, `PUT`, `HEAD`).

## 5. Production Security Guarantees Enforced at Startup

When `ENVIRONMENT=production`:
- FastAPI **disables** `/docs`, `/redoc`, and `/openapi.json`.
- Startup validation (`validate_production_safety()`) **refuses to boot** if `FRONTEND_ORIGIN` is `localhost`/HTTP, `DATABASE_URL` is `localhost`/SQLite, or Clerk keys are `sk_test_`/`pk_test_`.
- HSTS (`Strict-Transport-Security: max-age=31536000; includeSubDomains`) is sent **only** on production HTTPS requests (including reverse-proxy `X-Forwarded-Proto: https`).
