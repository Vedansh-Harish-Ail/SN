import uuid
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.models import Document, DocumentVisibility, FamilyMember, FamilyRole, Folder


def get_authorized_document(
    db: Session,
    document_id: uuid.UUID,
    membership: FamilyMember,
    *,
    require_owner: bool = False,
) -> Document:
    """Fetch a document and enforce family membership, visibility, and ownership rules."""
    doc = db.scalar(select(Document).where(Document.id == document_id))
    if doc is None or doc.family_id != membership.family_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    is_owner = doc.owner_id == membership.user_id
    if doc.visibility == DocumentVisibility.PRIVATE.value and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this private document.",
        )

    is_family_owner = membership.role == FamilyRole.OWNER.value
    if require_owner and not (is_owner or is_family_owner):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the document owner or family admin can modify or delete this document.",
        )

    return doc


def get_authorized_folder(
    db: Session,
    folder_id: uuid.UUID,
    membership: FamilyMember,
    *,
    require_owner: bool = False,
) -> Folder:
    """Fetch a folder and enforce family membership, visibility, and ownership rules."""
    folder = db.scalar(select(Folder).where(Folder.id == folder_id))
    if folder is None or folder.family_id != membership.family_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Folder not found.",
        )

    is_owner = folder.owner_id == membership.user_id
    if require_owner and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the folder owner can modify or delete this folder.",
        )

    if folder.visibility == DocumentVisibility.PRIVATE.value and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this private folder.",
        )

    return folder
