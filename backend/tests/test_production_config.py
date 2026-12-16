import pytest

from app.core.config import Settings, get_settings
from app.main import app


def _valid_prod_settings(**overrides) -> Settings:
    data = {
        "environment": "production",
        "frontend_origin": "https://vault.example.com",
        "database_url": "postgresql+psycopg://user:pass@ep-prod.neon.tech/neondb?sslmode=require",
        "clerk_secret_key": "sk_live_prod_secret",
        "clerk_publishable_key": "pk_live_prod_pub",
        "clerk_jwks_url": "https://clerk.vault.example.com/.well-known/jwks.json",
        "clerk_issuer": "https://clerk.vault.example.com",
        "b2_endpoint_url": "https://s3.eu-central-003.backblazeb2.com",
        "b2_bucket_name": "swami-nilaya-vault",
        "b2_key_id": "key_id_prod",
        "b2_application_key": "app_key_prod",
        "b2_region": "eu-central-003",
    }
    data.update(overrides)
    return Settings(**data)


def test_validate_production_safety_accepts_valid_prod():
    _valid_prod_settings().validate_production_safety()


def test_validate_production_safety_rejects_localhost_and_test_keys():
    with pytest.raises(RuntimeError):
        _valid_prod_settings(frontend_origin="http://localhost:5173").validate_production_safety()

    with pytest.raises(RuntimeError):
        _valid_prod_settings(clerk_secret_key="sk_test_123").validate_production_safety()

    with pytest.raises(RuntimeError):
        _valid_prod_settings(
            database_url="postgresql+psycopg://postgres:postgres@localhost:5432/swami_nilaya"
        ).validate_production_safety()


def test_security_headers_and_hsts_only_on_prod_https(client, monkeypatch):
    # Development: no HSTS, but security + CSP frame-ancestors headers present
    dev_resp = client.get("/api/v1/health")
    assert dev_resp.status_code == 200
    assert dev_resp.headers.get("Content-Security-Policy") == "frame-ancestors 'none'"
    assert dev_resp.headers.get("X-Frame-Options") == "DENY"
    assert dev_resp.headers.get("Referrer-Policy") == "no-referrer"
    assert dev_resp.headers.get("Cache-Control") == "no-store"
    assert "Strict-Transport-Security" not in dev_resp.headers

    # Production behind HTTPS reverse proxy: HSTS IS sent
    prod_cfg = _valid_prod_settings()
    monkeypatch.setattr("app.main.get_settings", lambda: prod_cfg)

    http_resp = client.get("/api/v1/health")
    assert "Strict-Transport-Security" not in http_resp.headers

    https_resp = client.get("/api/v1/health", headers={"x-forwarded-proto": "https"})
    assert (
        https_resp.headers.get("Strict-Transport-Security")
        == "max-age=31536000; includeSubDomains"
    )
