import uuid
from datetime import datetime, timedelta, timezone

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

from app.core.config import Settings
from app.core.security import verify_clerk_token
from app.models.models import Family, FamilyMember, FamilyRole, User
from tests.conftest import clear_authenticated_user, set_authenticated_user


VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"
VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"


def _seed_family_with_two_members(db_session):
    owner = User(clerk_user_id="clerk_owner", email="owner@family.test", full_name="Owner")
    member = User(clerk_user_id="clerk_member", email="member@family.test", full_name="Member")
    outsider = User(clerk_user_id="clerk_outsider", email="outsider@other.test", full_name="Outsider")
    db_session.add_all([owner, member, outsider])
    db_session.flush()

    family = Family(name="Swami Family", created_by=owner.id)
    db_session.add(family)
    db_session.flush()

    db_session.add_all([
        FamilyMember(family_id=family.id, user_id=owner.id, role=FamilyRole.OWNER.value),
        FamilyMember(family_id=family.id, user_id=member.id, role=FamilyRole.MEMBER.value),
    ])
    db_session.commit()
    return owner, member, outsider, family


def test_unauthenticated_visitor_cannot_access_documents(client):
    clear_authenticated_user()
    resp = client.get("/api/v1/documents")
    assert resp.status_code == 401


def test_security_and_robots_headers_present(client):
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.headers.get("X-Robots-Tag") == "noindex, nofollow"
    assert resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert resp.headers.get("X-Frame-Options") == "DENY"


def test_private_and_family_shared_permissions_and_id_tampering(client, db_session, fake_storage):
    owner, member, outsider, _ = _seed_family_with_two_members(db_session)

    # 1. Owner uploads a PRIVATE document and a FAMILY_SHARED document
    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    priv_resp = client.post(
        "/api/v1/documents/upload",
        files={"file": ("passport.pdf", VALID_PDF_BYTES, "application/pdf")},
        data={"visibility": "PRIVATE"},
    )
    assert priv_resp.status_code == 201
    private_doc_id = priv_resp.json()["id"]

    shared_resp = client.post(
        "/api/v1/documents/upload",
        files={"file": ("house_deed.png", VALID_PNG_BYTES, "image/png")},
        data={"visibility": "FAMILY_SHARED"},
    )
    assert shared_resp.status_code == 201
    shared_doc_id = shared_resp.json()["id"]

    # Ensure R2 keys are random UUID paths, not original filenames
    assert len(fake_storage.objects) == 2
    for key in fake_storage.objects:
        assert "passport" not in key
        assert "house_deed" not in key

    # 2. Family member CANNOT access owner's PRIVATE document (even by guessing/changing ID)
    set_authenticated_user(member.clerk_user_id, member.email, member.full_name)
    denied_priv = client.get(f"/api/v1/documents/{private_doc_id}/download-url")
    assert denied_priv.status_code == 403

    # 3. Family member CAN access FAMILY_SHARED document
    allowed_shared = client.get(f"/api/v1/documents/{shared_doc_id}/download-url")
    assert allowed_shared.status_code == 200
    assert "download_url" in allowed_shared.json()

    # 4. Family member CANNOT delete or modify owner's shared document
    denied_delete = client.delete(f"/api/v1/documents/{shared_doc_id}")
    assert denied_delete.status_code == 403

    # 5. Non-member outsider CANNOT access any family documents
    set_authenticated_user(outsider.clerk_user_id, outsider.email, outsider.full_name)
    outsider_list = client.get("/api/v1/documents")
    assert outsider_list.status_code == 403
    outsider_doc = client.get(f"/api/v1/documents/{shared_doc_id}/download-url")
    assert outsider_doc.status_code == 403

    # 6. Random nonexistent document ID returns 404 for valid member
    set_authenticated_user(member.clerk_user_id, member.email, member.full_name)
    missing_doc = client.get(f"/api/v1/documents/{uuid.uuid4()}/download-url")
    assert missing_doc.status_code == 404


def test_upload_rejects_disguised_executable_or_html(client, db_session):
    owner, _, _, _ = _seed_family_with_two_members(db_session)
    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)

    # Disguised HTML claiming to be application/pdf
    bad_pdf = client.post(
        "/api/v1/documents/upload",
        files={"file": ("evil.pdf", b"<script>alert(1)</script>", "application/pdf")},
        data={"visibility": "PRIVATE"},
    )
    assert bad_pdf.status_code == 400

    # Unsupported MIME type (executable)
    bad_exe = client.post(
        "/api/v1/documents/upload",
        files={"file": ("run.exe", b"MZ\x90\x00", "application/x-msdownload")},
        data={"visibility": "PRIVATE"},
    )
    assert bad_exe.status_code == 415


def test_expired_or_invalid_jwt_is_rejected(monkeypatch):
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()

    class _StubKey:
        key = public_key

    class _StubJWKClient:
        def get_signing_key_from_jwt(self, token):
            return _StubKey()

    monkeypatch.setattr("app.core.security._get_jwk_client", lambda url: _StubJWKClient())
    cfg = Settings(
        clerk_jwks_url="https://example.clerk.accounts.dev/.well-known/jwks.json",
        clerk_issuer="https://example.clerk.accounts.dev",
    )

    expired_token = jwt.encode(
        {
            "sub": "user_123",
            "iss": "https://example.clerk.accounts.dev",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
        },
        private_key,
        algorithm="RS256",
    )

    import pytest
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc_info:
        verify_clerk_token(expired_token, settings=cfg)
    assert exc_info.value.status_code == 401

    with pytest.raises(HTTPException) as exc_info2:
        verify_clerk_token("not.a.valid.jwt", settings=cfg)
    assert exc_info2.value.status_code == 401


def test_private_doc_feature_toggle_owner_only(client, db_session):
    owner, member, _, _ = _seed_family_with_two_members(db_session)

    # Member without private access enabled cannot upload PRIVATE document
    set_authenticated_user(member.clerk_user_id, member.email, member.full_name)
    blocked = client.post(
        "/api/v1/documents/upload",
        files={"file": ("secret.pdf", VALID_PDF_BYTES, "application/pdf")},
        data={"visibility": "PRIVATE"},
    )
    assert blocked.status_code == 403

    # Member cannot enable private access for themselves
    members = client.get("/api/v1/families/me/members").json()
    member_row_id = next(m["id"] for m in members if m["email"] == member.email)
    self_grant = client.patch(
        f"/api/v1/families/me/members/{member_row_id}/private-access",
        json={"can_use_private_docs": True},
    )
    assert self_grant.status_code == 403

    # Owner enables private access for the member
    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    granted = client.patch(
        f"/api/v1/families/me/members/{member_row_id}/private-access",
        json={"can_use_private_docs": True},
    )
    assert granted.status_code == 200
    assert granted.json()["can_use_private_docs"] is True

    # Member can now upload a PRIVATE document
    set_authenticated_user(member.clerk_user_id, member.email, member.full_name)
    allowed = client.post(
        "/api/v1/documents/upload",
        files={"file": ("secret.pdf", VALID_PDF_BYTES, "application/pdf")},
        data={"visibility": "PRIVATE"},
    )
    assert allowed.status_code == 201


def test_owner_only_shared_folders_and_member_upload_into_folder(client, db_session):
    owner, member, _, _ = _seed_family_with_two_members(db_session)

    # Member cannot create a FAMILY_SHARED folder
    set_authenticated_user(member.clerk_user_id, member.email, member.full_name)
    denied = client.post(
        "/api/v1/folders",
        json={"name": "General", "visibility": "FAMILY_SHARED"},
    )
    assert denied.status_code == 403

    # Owner creates a FAMILY_SHARED folder
    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    created = client.post(
        "/api/v1/folders",
        json={"name": "General", "visibility": "FAMILY_SHARED"},
    )
    assert created.status_code == 201
    folder_id = created.json()["id"]

    # Member can see the folder and upload a FAMILY_SHARED document into it
    set_authenticated_user(member.clerk_user_id, member.email, member.full_name)
    folders = client.get("/api/v1/folders").json()
    assert any(f["id"] == folder_id and f["name"] == "General" for f in folders)

    uploaded = client.post(
        "/api/v1/documents/upload",
        files={"file": ("income_cert.pdf", VALID_PDF_BYTES, "application/pdf")},
        data={"visibility": "FAMILY_SHARED", "folder_id": folder_id},
    )
    assert uploaded.status_code == 201
    assert uploaded.json()["folder_id"] == folder_id


def test_owner_can_delete_member_family_shared_document(client, db_session):
    owner, member, _, _ = _seed_family_with_two_members(db_session)

    # Member uploads a FAMILY_SHARED document
    set_authenticated_user(member.clerk_user_id, member.email, member.full_name)
    uploaded = client.post(
        "/api/v1/documents/upload",
        files={"file": ("shared_bill.pdf", VALID_PDF_BYTES, "application/pdf")},
        data={"visibility": "FAMILY_SHARED"},
    )
    assert uploaded.status_code == 201
    doc_id = uploaded.json()["id"]

    # Family owner/admin can delete that FAMILY_SHARED document
    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    deleted = client.delete(f"/api/v1/documents/{doc_id}")
    assert deleted.status_code == 204


def test_vault_bootstrap_returns_family_docs_folders_and_respects_role(client, db_session):
    owner, member, _, _ = _seed_family_with_two_members(db_session)

    # Member sees family + documents/folders, but empty members/invitations
    set_authenticated_user(member.clerk_user_id, member.email, member.full_name)
    member_boot = client.get("/api/v1/vault/bootstrap")
    assert member_boot.status_code == 200
    assert member_boot.json()["family"]["role"] == "MEMBER"
    assert member_boot.json()["members"] == []

    # Owner sees family + members list
    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    owner_boot = client.get("/api/v1/vault/bootstrap")
    assert owner_boot.status_code == 200
    assert owner_boot.json()["family"]["role"] == "OWNER"
    assert len(owner_boot.json()["members"]) == 2
