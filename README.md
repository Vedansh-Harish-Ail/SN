# Swami Nilaya

**Your Family. Your Documents. Your Private Space.**

Swami Nilaya is an invitation-only private family document vault delivered as an installable Progressive Web App (React + Vite + Tailwind CSS) backed by FastAPI, Neon PostgreSQL (local PostgreSQL in dev), Clerk Authentication, and Backblaze B2 private object storage.

## Key Capabilities

- **Invitation-Only Access:** Managed through Clerk in Invite-only mode and verified on every FastAPI request.
- **Private & Family-Shared Spaces:** Each member has a `PRIVATE` space and can deliberately share documents (`FAMILY_SHARED`) with their family.
- **Private Cloud Storage:** Files live in a private Backblaze B2 bucket via the S3-compatible API (`boto3`) under non-guessable UUID object keys, accessed only via short-lived presigned URLs after backend authorization.
- **Offline PWA Support:** Installable on Android and iOS; previously opened or explicitly saved documents are cached locally in IndexedDB.
- **Search Engine Privacy:** Disallowed via `robots.txt`, `noindex`/`nofollow` meta tags, and `X-Robots-Tag` headers.

## Documentation

- [Architecture](docs/architecture.md)
- [Database Design](docs/database-design.md)
- [Security](docs/security.md)
- [Setup Guide](docs/setup-guide.md)
- [API Documentation](docs/api-documentation.md)
