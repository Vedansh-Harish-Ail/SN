import uuid
from sqlalchemy.orm import Session

from app.models.models import ActivityLog


def record_activity(
    db: Session,
    *,
    family_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
    action: str,
    document_id: uuid.UUID | None = None,
    details: dict | None = None,
    ip_address: str | None = None,
) -> None:
    """Persist an audit trail entry for document and family operations."""
    entry = ActivityLog(
        family_id=family_id,
        actor_user_id=actor_user_id,
        document_id=document_id,
        action=action,
        details=details,
        ip_address=ip_address,
    )
    db.add(entry)
    db.commit()
