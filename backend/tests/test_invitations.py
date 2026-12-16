from datetime import datetime, timedelta, timezone
import uuid

from sqlalchemy import select

from app.models.models import (
    Document,
    DocumentVisibility,
    Family,
    FamilyInvitation,
    FamilyMember,
    FamilyRole,
    InvitationStatus,
    User,
)
from tests.conftest import set_authenticated_user


def _create_owner_and_family(db_session, *, clerk_id="clerk_owner1", email="owner@swami.test", name="Swami Family"):
    owner = User(clerk_user_id=clerk_id, email=email, full_name="Owner")
    db_session.add(owner)
    db_session.flush()
    family = Family(name=name, created_by=owner.id)
    db_session.add(family)
    db_session.flush()
    membership = FamilyMember(
        family_id=family.id,
        user_id=owner.id,
        role=FamilyRole.OWNER.value,
        can_use_private_docs=True,
    )
    db_session.add(membership)
    db_session.commit()
    return owner, family


def test_valid_invitation_acceptance_and_idempotency(client, db_session, monkeypatch):
    owner, family = _create_owner_and_family(db_session)
    monkeypatch.setattr("app.services.invitations.send_clerk_invitation", lambda *args, **kwargs: None)

    # Owner invites member with mixed-case/whitespace email -> normalized
    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    inv_resp = client.post(
        "/api/v1/families/me/invitations",
        json={"email": "  Member@Swami.Test "},
    )
    assert inv_resp.status_code == 200
    assert inv_resp.json()["email"] == "member@swami.test"
    assert inv_resp.json()["status"] == "PENDING"

    # Invited user logs in with verified email -> sees pending invitation
    set_authenticated_user("clerk_new_member", "member@swami.test", "New Member", email_verified=True)
    pending = client.get("/api/v1/invitations/pending")
    assert pending.status_code == 200
    assert pending.json()["has_pending_invitation"] is True
    assert pending.json()["family_name"] == family.name

    # Invited member CANNOT create another family while invitation is pending
    create_blocked = client.post("/api/v1/families", json={"name": "Rogue Family"})
    assert create_blocked.status_code == 403

    # Accept invitation
    accept1 = client.post("/api/v1/invitations/accept")
    assert accept1.status_code == 200
    assert accept1.json()["id"] == str(family.id)
    assert accept1.json()["role"] == "MEMBER"

    # Repeated acceptance is idempotent and does not duplicate FamilyMember
    accept2 = client.post("/api/v1/invitations/accept")
    assert accept2.status_code == 200
    members = db_session.scalars(
        select(FamilyMember).where(FamilyMember.family_id == family.id)
    ).all()
    assert len(members) == 2

    inv_row = db_session.scalar(
        select(FamilyInvitation).where(FamilyInvitation.email == "member@swami.test")
    )
    assert inv_row.status == InvitationStatus.ACCEPTED.value
    assert inv_row.accepted_at is not None

    # After joining, member still cannot create another family
    create_after = client.post("/api/v1/families", json={"name": "Second Family"})
    assert create_after.status_code == 409


def test_unverified_email_cannot_accept_invitation(client, db_session, monkeypatch):
    owner, _ = _create_owner_and_family(db_session)
    monkeypatch.setattr("app.services.invitations.send_clerk_invitation", lambda *args, **kwargs: None)

    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    client.post("/api/v1/families/me/invitations", json={"email": "unverified@swami.test"})

    set_authenticated_user("clerk_unv", "unverified@swami.test", "Unverified", email_verified=False)
    pending = client.get("/api/v1/invitations/pending")
    assert pending.status_code == 200
    assert pending.json()["has_pending_invitation"] is False

    accept = client.post("/api/v1/invitations/accept")
    assert accept.status_code == 403


def test_email_mismatch_cannot_accept_invitation(client, db_session, monkeypatch):
    owner, _ = _create_owner_and_family(db_session)
    monkeypatch.setattr("app.services.invitations.send_clerk_invitation", lambda *args, **kwargs: None)

    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    client.post("/api/v1/families/me/invitations", json={"email": "invited@swami.test"})

    set_authenticated_user("clerk_other", "someone_else@swami.test", "Other", email_verified=True)
    accept = client.post("/api/v1/invitations/accept")
    assert accept.status_code == 404


def test_expired_and_revoked_invitations_rejected(client, db_session, monkeypatch):
    owner, family = _create_owner_and_family(db_session)
    monkeypatch.setattr("app.services.invitations.send_clerk_invitation", lambda *args, **kwargs: None)

    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    exp_resp = client.post("/api/v1/families/me/invitations", json={"email": "expired@swami.test"})
    exp_id = exp_resp.json()["id"]

    # Force expiration in DB
    inv = db_session.get(FamilyInvitation, uuid.UUID(exp_id))
    inv.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
    db_session.commit()

    set_authenticated_user("clerk_exp", "expired@swami.test", "Expired", email_verified=True)
    assert client.post("/api/v1/invitations/accept").status_code == 403
    db_session.refresh(inv)
    assert inv.status == InvitationStatus.EXPIRED.value

    # Revoked invitation
    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    rev_resp = client.post("/api/v1/families/me/invitations", json={"email": "revoked@swami.test"})
    rev_id = rev_resp.json()["id"]
    revoke_call = client.post(f"/api/v1/families/me/invitations/{rev_id}/revoke")
    assert revoke_call.status_code == 200
    assert revoke_call.json()["status"] == "REVOKED"

    set_authenticated_user("clerk_rev", "revoked@swami.test", "Revoked", email_verified=True)
    assert client.post("/api/v1/invitations/accept").status_code == 403


def test_duplicate_invitation_and_existing_member_and_non_owner_invite(client, db_session, monkeypatch):
    owner, family = _create_owner_and_family(db_session)
    monkeypatch.setattr("app.services.invitations.send_clerk_invitation", lambda *args, **kwargs: None)

    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    assert client.post("/api/v1/families/me/invitations", json={"email": "dup@swami.test"}).status_code == 200
    # Duplicate active pending invitation
    assert client.post("/api/v1/families/me/invitations", json={"email": "DUP@swami.test"}).status_code == 409

    # Accept it
    set_authenticated_user("clerk_dup", "dup@swami.test", "Dup", email_verified=True)
    assert client.post("/api/v1/invitations/accept").status_code == 200

    # Non-owner cannot invite
    assert client.post("/api/v1/families/me/invitations", json={"email": "third@swami.test"}).status_code == 403

    # Owner cannot invite someone who is already a member
    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    assert client.post("/api/v1/families/me/invitations", json={"email": "dup@swami.test"}).status_code == 409


def test_clerk_failure_rolls_back_pending_invitation(client, db_session, monkeypatch):
    owner, _ = _create_owner_and_family(db_session)

    def _boom(*args, **kwargs):
        raise RuntimeError("Clerk unavailable")

    monkeypatch.setattr("app.services.invitations.send_clerk_invitation", _boom)

    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    resp = client.post("/api/v1/families/me/invitations", json={"email": "fail@swami.test"})
    assert resp.status_code == 502

    row = db_session.scalar(select(FamilyInvitation).where(FamilyInvitation.email == "fail@swami.test"))
    assert row is None


def test_cross_family_isolation_after_joining(client, db_session, monkeypatch):
    owner_a, family_a = _create_owner_and_family(
        db_session, clerk_id="clerk_a", email="a@swami.test", name="Family A"
    )
    owner_b, family_b = _create_owner_and_family(
        db_session, clerk_id="clerk_b", email="b@other.test", name="Family B"
    )

    doc_b = Document(
        family_id=family_b.id,
        owner_id=owner_b.id,
        original_filename="b_shared.pdf",
        storage_object_key="families/b/docs/uuid1.pdf",
        visibility=DocumentVisibility.FAMILY_SHARED.value,
        mime_type="application/pdf",
        file_size=123,
    )
    db_session.add(doc_b)
    db_session.commit()

    monkeypatch.setattr("app.services.invitations.send_clerk_invitation", lambda *args, **kwargs: None)
    set_authenticated_user(owner_a.clerk_user_id, owner_a.email, owner_a.full_name)
    client.post("/api/v1/families/me/invitations", json={"email": "member_a@swami.test"})

    set_authenticated_user("clerk_ma", "member_a@swami.test", "Member A", email_verified=True)
    assert client.post("/api/v1/invitations/accept").status_code == 200

    # Member A cannot access Family B's FAMILY_SHARED document
    resp = client.get(f"/api/v1/documents/{doc_b.id}/download-url")
    assert resp.status_code == 404


def test_custom_domain_fallback_provisions_clerk_user(client, db_session, monkeypatch):
    owner, family = _create_owner_and_family(db_session)
    created_users = []

    class FakeErrorItem:
        code = "feature_requires_custom_domain"
        message = "Invitations requires a custom domain."
        long_message = "Invitations requires a custom domain. Add a custom domain to unlock this feature."

    class FakeClerkError(Exception):
        class data:
            errors = [FakeErrorItem()]

    class FakeInvitations:
        def create(self, *, request):
            raise FakeClerkError()

    class FakeUsers:
        def list(self, *, email_address):
            return []

        def create(self, *, request):
            created_users.append(request)
            return {"id": "user_123"}

    class FakeClerk:
        def __init__(self, *, bearer_auth):
            self.invitations = FakeInvitations()
            self.users = FakeUsers()

    monkeypatch.setattr("clerk_backend_api.Clerk", FakeClerk)
    from app.core.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "clerk_secret_key", "sk_test_dummy")

    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    resp = client.post("/api/v1/families/me/invitations", json={"email": "kuharish460@gmail.com"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["email"] == "kuharish460@gmail.com"
    assert body["delivery_mode"] == "provisioned"
    assert len(created_users) == 1
    assert created_users[0]["email_address"] == ["kuharish460@gmail.com"]
    assert created_users[0]["skip_password_requirement"] is True
    assert created_users[0]["public_metadata"]["family_id"] == str(family.id)


def test_owner_can_promote_demote_and_remove_member(client, db_session, monkeypatch):
    owner, family = _create_owner_and_family(db_session)
    monkeypatch.setattr("app.services.invitations.send_clerk_invitation", lambda *args, **kwargs: "emailed")

    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    client.post("/api/v1/families/me/invitations", json={"email": "coowner@swami.test"})

    set_authenticated_user("clerk_co", "coowner@swami.test", "Co Owner", email_verified=True)
    assert client.post("/api/v1/invitations/accept").status_code == 200

    set_authenticated_user(owner.clerk_user_id, owner.email, owner.full_name)
    members = client.get("/api/v1/families/me/members").json()
    co_member = next(m for m in members if m["email"] == "coowner@swami.test")
    owner_member = next(m for m in members if m["email"] == owner.email)

    # Owner cannot demote self
    self_demote = client.patch(
        f"/api/v1/families/me/members/{owner_member['id']}/role",
        json={"role": "MEMBER"},
    )
    assert self_demote.status_code == 400

    # Promote member to OWNER (co-owner)
    promoted = client.patch(
        f"/api/v1/families/me/members/{co_member['id']}/role",
        json={"role": "OWNER"},
    )
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "OWNER"
    assert promoted.json()["can_use_private_docs"] is True

    # Owner cannot remove self
    self_remove = client.delete(f"/api/v1/families/me/members/{owner_member['id']}")
    assert self_remove.status_code == 400

    # Remove the member
    removed = client.delete(f"/api/v1/families/me/members/{co_member['id']}")
    assert removed.status_code == 200
    assert removed.json()["status"] == "removed"

    # Removed user no longer has family access
    set_authenticated_user("clerk_co", "coowner@swami.test", "Co Owner", email_verified=True)
    assert client.get("/api/v1/families/me").status_code == 403
