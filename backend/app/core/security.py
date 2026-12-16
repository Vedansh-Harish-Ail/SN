from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.database.session import get_db
from app.models.models import FamilyMember, FamilyRole, User

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class ClerkClaims:
    """Verified claims extracted from a Clerk session JWT or Clerk Backend API."""

    clerk_user_id: str
    email: str
    full_name: str
    email_verified: bool = False


@lru_cache(maxsize=4)
def _get_jwk_client(jwks_url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(jwks_url, cache_keys=True)


def _fetch_clerk_user_email(clerk_user_id: str, secret_key: str) -> tuple[str, bool, str]:
    """Fetch trusted email and verification status from Clerk's Backend API."""
    from clerk_backend_api import Clerk

    clerk = Clerk(bearer_auth=secret_key)
    clerk_user = clerk.users.get(user_id=clerk_user_id)
    primary_id = getattr(clerk_user, "primary_email_address_id", None)
    email_addresses = getattr(clerk_user, "email_addresses", None) or []

    chosen = None
    for addr in email_addresses:
        if getattr(addr, "id", None) == primary_id:
            chosen = addr
            break
    if chosen is None and email_addresses:
        chosen = email_addresses[0]

    email_str = ""
    is_verified = False
    if chosen is not None:
        email_str = str(getattr(chosen, "email_address", "") or "").strip().lower()
        verification = getattr(chosen, "verification", None)
        is_verified = getattr(verification, "status", None) == "verified"

    first = getattr(clerk_user, "first_name", "") or ""
    last = getattr(clerk_user, "last_name", "") or ""
    full_name = f"{first} {last}".strip()
    return email_str, is_verified, full_name


def verify_clerk_token(token: str, settings: Settings | None = None) -> ClerkClaims:
    """Verify a Clerk RS256 JWT using Clerk's JWKS endpoint."""
    cfg = settings or get_settings()
    if not cfg.clerk_jwks_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication provider is not configured.",
        )

    try:
        jwk_client = _get_jwk_client(cfg.clerk_jwks_url)
        signing_key = jwk_client.get_signing_key_from_jwt(token)

        decode_kwargs: dict[str, Any] = {
            "algorithms": ["RS256"],
            "options": {"require": ["exp", "sub"]},
        }
        if cfg.clerk_issuer:
            decode_kwargs["issuer"] = cfg.clerk_issuer
        if cfg.clerk_allowed_audience:
            decode_kwargs["audience"] = cfg.clerk_allowed_audience
        else:
            decode_kwargs["options"]["verify_aud"] = False

        payload = jwt.decode(token, signing_key.key, **decode_kwargs)
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate authentication credentials.",
        ) from exc

    clerk_user_id = payload.get("sub")
    if not clerk_user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing subject claim.",
        )

    raw_email = payload.get("email") or payload.get("primary_email_address") or ""
    email = str(raw_email).strip().lower()
    email_verified = bool(payload.get("email_verified"))
    full_name = str(payload.get("name") or payload.get("full_name") or "").strip()

    if (not email or not email_verified) and cfg.clerk_secret_key:
        try:
            api_email, api_verified, api_name = _fetch_clerk_user_email(
                clerk_user_id, cfg.clerk_secret_key
            )
            if api_email:
                email = api_email
                email_verified = api_verified
            if api_name and not full_name:
                full_name = api_name
        except Exception:
            pass

    if not email:
        email = f"{clerk_user_id}@clerk.local"
        email_verified = False

    return ClerkClaims(
        clerk_user_id=clerk_user_id,
        email=email,
        full_name=full_name,
        email_verified=email_verified,
    )


def get_current_claims(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> ClerkClaims:
    """Extract and verify the Bearer JWT from the Authorization header."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return verify_clerk_token(credentials.credentials)


def get_current_user(
    claims: ClerkClaims = Depends(get_current_claims),
    db: Session = Depends(get_db),
) -> User:
    """Resolve the authenticated Clerk user to a local User record."""
    normalized_email = claims.email.strip().lower()
    user = db.scalar(select(User).where(User.clerk_user_id == claims.clerk_user_id))
    if user is None:
        user = User(
            clerk_user_id=claims.clerk_user_id,
            email=normalized_email,
            full_name=claims.full_name,
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    elif claims.email_verified and user.email != normalized_email:
        user.email = normalized_email
        if claims.full_name and not user.full_name:
            user.full_name = claims.full_name
        db.commit()
        db.refresh(user)

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is disabled.",
        )
    return user


def get_current_membership(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FamilyMember:
    """Return the user's active family membership or reject non-members."""
    membership = db.scalar(
        select(FamilyMember).where(FamilyMember.user_id == current_user.id)
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not belong to a family vault yet.",
        )
    return membership


def require_family_owner(
    membership: FamilyMember = Depends(get_current_membership),
) -> FamilyMember:
    """Ensure the authenticated family member has the OWNER role."""
    if membership.role != FamilyRole.OWNER.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the family owner can perform this action.",
        )
    return membership
