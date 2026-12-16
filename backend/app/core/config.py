from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    app_name: str = "Swami Nilaya"
    environment: str = "development"
    frontend_origin: str = "http://localhost:5173"

    # Database
    database_url: str = "sqlite:///./swami_nilaya_dev.db"

    # Clerk Authentication
    clerk_secret_key: str = ""
    clerk_publishable_key: str = ""
    clerk_jwks_url: str = ""
    clerk_issuer: str = ""
    clerk_allowed_audience: str = ""

    # Backblaze B2 (S3-Compatible API)
    b2_endpoint_url: str = ""
    b2_bucket_name: str = "swami-nilaya-vault"
    b2_key_id: str = ""
    b2_application_key: str = ""
    b2_region: str = "eu-central-003"
    b2_presigned_url_expiry_seconds: int = 120

    # Security & Upload Limits
    max_upload_size_bytes: int = 25 * 1024 * 1024  # 25 MB
    rate_limit_requests_per_minute: int = 60

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() == "production"

    def validate_production_safety(self) -> None:
        """Fail fast if production mode is started with development or localhost settings."""
        if not self.is_production:
            return

        errors: list[str] = []
        origin = self.frontend_origin.strip().lower()
        if not origin.startswith("https://") or "localhost" in origin or "127.0.0.1" in origin:
            errors.append("FRONTEND_ORIGIN must be a non-localhost https:// URL in production.")

        db_url = self.database_url.strip().lower()
        if db_url.startswith("sqlite") or "localhost" in db_url or "127.0.0.1" in db_url:
            errors.append("DATABASE_URL must point to a remote PostgreSQL host in production.")

        if not self.clerk_secret_key or self.clerk_secret_key.startswith("sk_test_"):
            errors.append("CLERK_SECRET_KEY must be a production (sk_live_) key in production.")
        if self.clerk_publishable_key and self.clerk_publishable_key.startswith("pk_test_"):
            errors.append("CLERK_PUBLISHABLE_KEY must be a production (pk_live_) key in production.")
        if not self.clerk_jwks_url.startswith("https://") or not self.clerk_issuer.startswith("https://"):
            errors.append("CLERK_JWKS_URL and CLERK_ISSUER must be https:// URLs in production.")

        if not self.b2_endpoint_url.startswith("https://") or not self.b2_key_id or not self.b2_application_key:
            errors.append("Backblaze B2 credentials and https:// endpoint must be configured in production.")

        if errors:
            raise RuntimeError("Invalid production configuration: " + " ".join(errors))


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
