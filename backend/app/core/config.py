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
    clerk_jwks_url: str = ""
    clerk_issuer: str = ""
    clerk_allowed_audience: str = ""

    # Backblaze B2 (S3-Compatible API)
    b2_endpoint_url: str = ""
    b2_bucket_name: str = "swami-nilaya-vault"
    b2_key_id: str = ""
    b2_application_key: str = ""
    b2_region: str = "us-west-004"
    b2_presigned_url_expiry_seconds: int = 120

    # Security & Upload Limits
    max_upload_size_bytes: int = 25 * 1024 * 1024  # 25 MB
    rate_limit_requests_per_minute: int = 60

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
