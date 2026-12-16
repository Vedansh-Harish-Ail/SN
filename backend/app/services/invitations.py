from datetime import datetime, timezone
import json
import logging
import re
import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.models import (
    ActivityLog,
    Family,
    FamilyInvitation,
    FamilyMember,
    FamilyRole,
    InvitationStatus,
    User,
)

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
logger = logging.getLogger(__name__)


def _extract_clerk_error_code(exc: Exception) -> str | None:
    """Return the first Clerk error code if present on a Clerk SDK exception."""
    data = getattr(exc, "data", None)
    errors = getattr(data, "errors", None) if data is not None else None
    if errors:
        code = getattr(errors[0], "code", None)
        if code:
            return str(code)

    body = getattr(exc, "body", None)
    if isinstance(body, str) and body.strip():
        try:
            parsed = json.loads(body)
            err_list = parsed.get("errors") if isinstance(parsed, dict) else None
            if isinstance(err_list, list) and err_list and isinstance(err_list[0], dict):
                code = err_list[0].get("code")
                if code:
                    return str(code)
        except Exception:
            pass
    return None


def _extract_clerk_error_detail(exc: Exception) -> str:
    """Return a concise, secret-free error message from a Clerk SDK exception."""
    data = getattr(exc, "data", None)
    errors = getattr(data, "errors", None) if data is not None else None
    if errors:
        first = errors[0]
        msg = getattr(first, "long_message", None) or getattr(first, "message", None)
        code = getattr(first, "code", None)
        if msg and code:
            return f"{msg} ({code})"
        if msg:
            return str(msg)

    body = getattr(exc, "body", None)
    if isinstance(body, str) and body.strip():
        try:
            parsed = json.loads(body)
            err_list = parsed.get("errors") if isinstance(parsed, dict) else None
            if isinstance(err_list, list) and err_list:
                first = err_list[0]
                if isinstance(first, dict):
                    msg = first.get("long_message") or first.get("message")
                    code = first.get("code")
                    if msg and code:
                        return f"{msg} ({code})"
                    if msg:
                        return str(msg)
        except Exception:
            pass

    raw_msg = getattr(exc, "message", None) or str(exc)
    return str(raw_msg).strip()[:300]


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def normalize_email(email: str) -> str:
    cleaned = (email or "").strip().lower()
    if not _EMAIL_RE.match(cleaned):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a valid email address.",
        )
    return cleaned


def _provision_clerk_user(clerk, *, email: str, family_id: uuid.UUID) -> None:
    """Ensure the invited email has a passwordless-capable Clerk user in Restricted mode."""
    existing = clerk.users.list(email_address=[email])
    if existing:
        return
    clerk.users.create(
        request={
            "email_address": [email],
            "skip_password_checks": True,
            "skip_password_requirement": True,
            "public_metadata": {
                "family_id": str(family_id),
                "role": FamilyRole.MEMBER.value,
            },
        }
    )


def send_clerk_invitation(
    settings: Settings,
    *,
    email: str,
    family_id: uuid.UUID,
    redirect_url: str | None = None,
) -> str:
    """Send an invitation email via Clerk, or provision in Restricted mode if custom domain is absent."""
    if not settings.clerk_secret_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Clerk secret key is not configured.",
        )

    from clerk_backend_api import Clerk

    clerk = Clerk(bearer_auth=settings.clerk_secret_key)
    invite_request: dict = {
        "email_address": email,
        "ignore_existing": True,
        "public_metadata": {
            "family_id": str(family_id),
            "role": FamilyRole.MEMBER.value,
        },
    }
    effective_redirect = redirect_url
    if not effective_redirect and settings.frontend_origin:
        origin = settings.frontend_origin.split(",")[0].strip()
        if origin.startswith("https://") or origin.startswith("http://"):
            effective_redirect = origin
    if effective_redirect:
        invite_request["redirect_url"] = effective_redirect
    try:
        clerk.invitations.create(request=invite_request)
        return "emailed"
    except Exception as exc:
        if _extract_clerk_error_code(exc) == "feature_requires_custom_domain":
            logger.info(
                "Clerk invitations require a custom domain; provisioning invited user in Clerk for %s.",
                email,
            )
            _provision_clerk_user(clerk, email=email, family_id=family_id)
            return "provisioned"
        raise


def create_family_invitation(
    db: Session,
    *,
    settings: Settings,
    owner_membership: FamilyMember,
    raw_email: str,
    redirect_url: str | None,
    ip_address: str | None,
) -> FamilyInvitation:
    """Create a pending PostgreSQL invitation and dispatch the Clerk invite atomically."""
    email = normalize_email(raw_email)

    existing_member = db.scalar(
        select(FamilyMember)
        .join(User, User.id == FamilyMember.user_id)
        .where(
            FamilyMember.family_id == owner_membership.family_id,
            User.email == email,
        )
    )
    if existing_member is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This user is already a member of your family vault.",
        )

    now = _utc_now()
    existing_pending = db.scalar(
        select(FamilyInvitation).where(
            FamilyInvitation.family_id == owner_membership.family_id,
            FamilyInvitation.email == email,
            FamilyInvitation.status == InvitationStatus.PENDING.value,
        )
    )
    if existing_pending is not None:
        if _as_utc(existing_pending.expires_at) > now:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An active pending invitation already exists for this email.",
            )
        existing_pending.status = InvitationStatus.EXPIRED.value
        db.flush()

    invitation = FamilyInvitation(
        family_id=owner_membership.family_id,
        email=email,
        invited_by=owner_membership.user_id,
        status=InvitationStatus.PENDING.value,
    )
    db.add(invitation)
    db.flush()

    try:
        delivery_mode = (
            send_clerk_invitation(
                settings,
                email=email,
                family_id=owner_membership.family_id,
                redirect_url=redirect_url,
            )
            or "emailed"
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        clerk_detail = _extract_clerk_error_detail(exc)
        logger.warning("Clerk invitation failed for %s: %s", email, clerk_detail)
        detail = (
            f"Failed to send invitation through Clerk: {clerk_detail}"
            if clerk_detail
            else "Failed to send invitation through Clerk."
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=detail,
        ) from exc

    db.add(
        ActivityLog(
            family_id=owner_membership.family_id,
            actor_user_id=owner_membership.user_id,
            action="MEMBER_INVITED",
            details={
                "invited_email": email,
                "invitation_id": str(invitation.id),
                "delivery_mode": delivery_mode,
            },
            ip_address=ip_address,
        )
    )
    db.commit()
    db.refresh(invitation)
    invitation.delivery_mode = delivery_mode
    return invitation


def get_valid_pending_invitation(
    db: Session,
    *,
    email: str,
    email_verified: bool,
) -> tuple[FamilyInvitation | None, Family | None]:
    """Return a valid, unexpired pending invitation for a verified email."""
    if not email_verified:
        return None, None

    cleaned = email.strip().lower()
    now = _utc_now()
    pending_list = list(
        db.scalars(
            select(FamilyInvitation)
            .where(
                FamilyInvitation.email == cleaned,
                FamilyInvitation.status == InvitationStatus.PENDING.value,
            )
            .order_by(FamilyInvitation.created_at.desc())
        ).all()
    )

    valid_inv = None
    expired_any = False
    for inv in pending_list:
        if _as_utc(inv.expires_at) <= now:
            inv.status = InvitationStatus.EXPIRED.value
            expired_any = True
        elif valid_inv is None:
            valid_inv = inv

    if expired_any:
        db.commit()

    if valid_inv is None:
        return None, None

    family = db.scalar(select(Family).where(Family.id == valid_inv.family_id))
    return valid_inv, family


def accept_family_invitation(
    db: Session,
    *,
    current_user: User,
    verified_email: str,
    email_verified: bool,
    ip_address: str | None,
) -> tuple[Family, FamilyMember]:
    """Verify and accept a pending invitation inside a single database transaction."""
    if not email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="A verified email address is required to accept a family invitation.",
        )

    cleaned_email = verified_email.strip().lower()
    now = _utc_now()

    invitations = list(
        db.scalars(
            select(FamilyInvitation)
            .where(FamilyInvitation.email == cleaned_email)
            .order_by(FamilyInvitation.created_at.desc())
        ).all()
    )

    existing_membership = db.scalar(
        select(FamilyMember).where(FamilyMember.user_id == current_user.id)
    )

    if existing_membership is not None:
        # Idempotent: if already a member of the invited family, return existing membership cleanly.
        for inv in invitations:
            if inv.family_id == existing_membership.family_id and inv.status in (
                InvitationStatus.PENDING.value,
                InvitationStatus.ACCEPTED.value,
            ):
                if inv.status == InvitationStatus.PENDING.value:
                    inv.status = InvitationStatus.ACCEPTED.value
                    inv.accepted_at = now
                    db.commit()
                family = db.scalar(select(Family).where(Family.id == existing_membership.family_id))
                return family, existing_membership

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already belong to a family vault.",
        )

    if not invitations:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No invitation found for your verified email.",
        )

    target = next(
        (i for i in invitations if i.status == InvitationStatus.PENDING.value),
        invitations[0],
    )

    if target.status == InvitationStatus.REVOKED.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This invitation has been revoked.",
        )

    if target.status == InvitationStatus.EXPIRED.value or _as_utc(target.expires_at) <= now:
        if target.status == InvitationStatus.PENDING.value:
            target.status = InvitationStatus.EXPIRED.value
            db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This invitation has expired.",
        )

    family = db.scalar(select(Family).where(Family.id == target.family_id))
    if family is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invited family no longer exists.",
        )

    membership = FamilyMember(
        family_id=target.family_id,
        user_id=current_user.id,
        role=FamilyRole.MEMBER.value,
        can_use_private_docs=False,
    )
    db.add(membership)

    target.status = InvitationStatus.ACCEPTED.value
    target.accepted_at = now

    db.add(
        ActivityLog(
            family_id=target.family_id,
            actor_user_id=current_user.id,
            action="INVITATION_ACCEPTED",
            details={"email": cleaned_email, "invitation_id": str(target.id)},
            ip_address=ip_address,
        )
    )
    db.commit()
    db.refresh(membership)
    return family, membership


def revoke_family_invitation(
    db: Session,
    *,
    owner_membership: FamilyMember,
    invitation_id: uuid.UUID,
    ip_address: str | None,
) -> FamilyInvitation:
    """Revoke a pending invitation (OWNER-only)."""
    inv = db.scalar(
        select(FamilyInvitation).where(
            FamilyInvitation.id == invitation_id,
            FamilyInvitation.family_id == owner_membership.family_id,
        )
    )
    if inv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation not found.",
        )
    if inv.status != InvitationStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot revoke an invitation with status {inv.status}.",
        )

    inv.status = InvitationStatus.REVOKED.value
    db.add(
        ActivityLog(
            family_id=owner_membership.family_id,
            actor_user_id=owner_membership.user_id,
            action="INVITATION_REVOKED",
            details={"email": inv.email, "invitation_id": str(inv.id)},
            ip_address=ip_address,
        )
    )
    db.commit()
    db.refresh(inv)
    return inv
