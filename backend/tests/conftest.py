import uuid
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import ClerkClaims, get_current_claims
from app.database.session import Base, get_db
from app.main import app
from app.services.b2_storage import get_storage_service


class InMemoryB2Storage:
    """Fake B2 storage backend for isolated security and API tests."""

    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    @staticmethod
    def generate_object_key(family_id: uuid.UUID, extension: str) -> str:
        return f"families/{family_id}/docs/{uuid.uuid4()}{extension}"

    def upload_bytes(self, object_key: str, data: bytes, content_type: str) -> None:
        self.objects[object_key] = data

    def create_presigned_download_url(
        self, object_key: str, filename: str, expires_in: int | None = None
    ) -> str:
        return f"https://b2-private.example.invalid/{object_key}?X-Amz-Expires={expires_in or 120}"

    def delete_object(self, object_key: str) -> None:
        self.objects.pop(object_key, None)


@pytest.fixture()
def db_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def fake_storage():
    return InMemoryB2Storage()


@pytest.fixture()
def client(db_session, fake_storage):
    def _override_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_storage_service] = lambda: fake_storage
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def set_authenticated_user(
    clerk_user_id: str, email: str, full_name: str, *, email_verified: bool = True
):
    app.dependency_overrides[get_current_claims] = lambda: ClerkClaims(
        clerk_user_id=clerk_user_id,
        email=email,
        full_name=full_name,
        email_verified=email_verified,
    )


def clear_authenticated_user():
    app.dependency_overrides.pop(get_current_claims, None)
