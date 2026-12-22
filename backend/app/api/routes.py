import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import (
    ClerkClaims,
    get_current_claims,
    get_current_membership,
    get_current_user,
    require_family_owner,
)
from app.database.session import get_db
from app.models.models import (
    ActivityLog,
    Document,
    DocumentVisibility,
    Family,
    FamilyInvitation,
    FamilyMember,
    FamilyRole,
    Folder,
    User,
)
from app.schemas.schemas import (
    ActivityLogOut,
    DocumentOut,
    DocumentUpdate,
    DownloadUrlOut,
    FamilyCreate,
    FamilyMemberOut,
    FamilyOut,
    FolderCreate,
    FolderOut,
    InvitationCreate,
    InvitationOut,
    MemberPrivateAccessUpdate,
    MemberRoleUpdate,
    PendingInvitationOut,
    UserOut,
    VaultBootstrapOut,
    VisibilityType,
)
from app.services.audit import record_activity
from app.services.permissions import get_authorized_document, get_authorized_folder
from app.services.b2_storage import B2StorageService, get_storage_service
from app.services.invitations import (
    accept_family_invitation,
    create_family_invitation,
    get_valid_pending_invitation,
    revoke_family_invitation,
)
from app.utils.file_validation import sanitize_filename, validate_upload

router = APIRouter()


@router.get("/health", tags=["Health"])
def health_check():
    return {"status": "ok", "service": "Swami Nilaya API"}


@router.get("/me", response_model=UserOut, tags=["Auth"])
def read_current_user(current_user: User = Depends(get_current_user)):
    return current_user


# --- Family & Invitations ---


@router.post("/families", response_model=FamilyOut, status_code=status.HTTP_201_CREATED, tags=["Families"])
def create_family(
    payload: FamilyCreate,
    request: Request,
    claims: ClerkClaims = Depends(get_current_claims),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing = db.scalar(select(FamilyMember).where(FamilyMember.user_id == current_user.id))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already belong to a family vault.",
        )

    pending_inv, _ = get_valid_pending_invitation(
        db,
        email=claims.email,
        email_verified=claims.email_verified,
    )
    if pending_inv is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You have a pending family invitation. Please accept it instead of creating a new family.",
        )

    family = Family(name=payload.name.strip(), created_by=current_user.id)
    db.add(family)
    db.flush()

    membership = FamilyMember(
        family_id=family.id,
        user_id=current_user.id,
        role=FamilyRole.OWNER.value,
        can_use_private_docs=True,
    )
    db.add(membership)
    db.commit()
    db.refresh(family)

    record_activity(
        db,
        family_id=family.id,
        actor_user_id=current_user.id,
        action="FAMILY_CREATED",
        details={"family_name": family.name},
        ip_address=request.client.host if request.client else None,
    )
    return FamilyOut(
        id=family.id,
        name=family.name,
        role=FamilyRole.OWNER.value,
        can_use_private_docs=True,
    )


@router.get("/families/me", response_model=FamilyOut, tags=["Families"])
def get_my_family(
    membership: FamilyMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    family = db.scalar(select(Family).where(Family.id == membership.family_id))
    if family is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Family not found.")
    can_private = membership.role == FamilyRole.OWNER.value or membership.can_use_private_docs
    return FamilyOut(
        id=family.id,
        name=family.name,
        role=membership.role,
        can_use_private_docs=can_private,
    )


@router.get("/vault/bootstrap", response_model=VaultBootstrapOut, tags=["Families"])
def get_vault_bootstrap(
    membership: FamilyMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    """Return family, folders, documents (and owner members/invitations) in one round-trip."""
    family = db.scalar(select(Family).where(Family.id == membership.family_id))
    if family is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Family not found.")

    can_private = membership.role == FamilyRole.OWNER.value or membership.can_use_private_docs
    family_out = FamilyOut(
        id=family.id,
        name=family.name,
        role=membership.role,
        can_use_private_docs=can_private,
    )

    folders = list(
        db.scalars(
            select(Folder)
            .where(
                Folder.family_id == membership.family_id,
                or_(
                    Folder.visibility == DocumentVisibility.FAMILY_SHARED.value,
                    Folder.owner_id == membership.user_id,
                ),
            )
            .order_by(Folder.name.asc())
        ).all()
    )

    documents = list(
        db.scalars(
            select(Document)
            .where(
                Document.family_id == membership.family_id,
                or_(
                    Document.visibility == DocumentVisibility.FAMILY_SHARED.value,
                    Document.owner_id == membership.user_id,
                ),
            )
            .order_by(Document.created_at.desc())
        ).all()
    )

    members: list[FamilyMemberOut] = []
    invitations: list[FamilyInvitation] = []
    if membership.role == FamilyRole.OWNER.value:
        rows = db.execute(
            select(FamilyMember, User)
            .join(User, User.id == FamilyMember.user_id)
            .where(FamilyMember.family_id == membership.family_id)
            .order_by(FamilyMember.joined_at.asc())
        ).all()
        members = [
            FamilyMemberOut(
                id=member.id,
                user_id=user.id,
                email=user.email,
                full_name=user.full_name,
                role=member.role,
                can_use_private_docs=(
                    member.role == FamilyRole.OWNER.value or member.can_use_private_docs
                ),
                joined_at=member.joined_at,
            )
            for member, user in rows
        ]
        invitations = list(
            db.scalars(
                select(FamilyInvitation)
                .where(FamilyInvitation.family_id == membership.family_id)
                .order_by(FamilyInvitation.created_at.desc())
            ).all()
        )

    return VaultBootstrapOut(
        family=family_out,
        documents=documents,
        folders=folders,
        members=members,
        invitations=invitations,
    )


@router.get("/families/me/members", response_model=list[FamilyMemberOut], tags=["Families"])
def list_family_members(
    membership: FamilyMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(FamilyMember, User)
        .join(User, User.id == FamilyMember.user_id)
        .where(FamilyMember.family_id == membership.family_id)
        .order_by(FamilyMember.joined_at.asc())
    ).all()
    return [
        FamilyMemberOut(
            id=member.id,
            user_id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=member.role,
            can_use_private_docs=(
                member.role == FamilyRole.OWNER.value or member.can_use_private_docs
            ),
            joined_at=member.joined_at,
        )
        for member, user in rows
    ]


@router.patch(
    "/families/me/members/{member_id}/private-access",
    response_model=FamilyMemberOut,
    tags=["Families"],
)
def update_member_private_access(
    member_id: uuid.UUID,
    payload: MemberPrivateAccessUpdate,
    request: Request,
    owner_membership: FamilyMember = Depends(require_family_owner),
    db: Session = Depends(get_db),
):
    row = db.execute(
        select(FamilyMember, User)
        .join(User, User.id == FamilyMember.user_id)
        .where(
            FamilyMember.id == member_id,
            FamilyMember.family_id == owner_membership.family_id,
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Family member not found.")

    member, user = row
    if member.role == FamilyRole.OWNER.value:
        member.can_use_private_docs = True
    else:
        member.can_use_private_docs = payload.can_use_private_docs
    db.commit()
    db.refresh(member)

    record_activity(
        db,
        family_id=owner_membership.family_id,
        actor_user_id=owner_membership.user_id,
        action="MEMBER_PRIVATE_ACCESS_UPDATED",
        details={"member_email": user.email, "can_use_private_docs": member.can_use_private_docs},
        ip_address=request.client.host if request.client else None,
    )
    return FamilyMemberOut(
        id=member.id,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=member.role,
        can_use_private_docs=(
            member.role == FamilyRole.OWNER.value or member.can_use_private_docs
        ),
        joined_at=member.joined_at,
    )


@router.patch(
    "/families/me/members/{member_id}/role",
    response_model=FamilyMemberOut,
    tags=["Families"],
)
def update_member_role(
    member_id: uuid.UUID,
    payload: MemberRoleUpdate,
    request: Request,
    owner_membership: FamilyMember = Depends(require_family_owner),
    db: Session = Depends(get_db),
):
    row = db.execute(
        select(FamilyMember, User)
        .join(User, User.id == FamilyMember.user_id)
        .where(
            FamilyMember.id == member_id,
            FamilyMember.family_id == owner_membership.family_id,
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Family member not found.")

    member, user = row
    if member.id == owner_membership.id and payload.role != FamilyRole.OWNER.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove your own owner role.",
        )

    member.role = payload.role
    if payload.role == FamilyRole.OWNER.value:
        member.can_use_private_docs = True
    db.commit()
    db.refresh(member)

    record_activity(
        db,
        family_id=owner_membership.family_id,
        actor_user_id=owner_membership.user_id,
        action="MEMBER_ROLE_UPDATED",
        details={"member_email": user.email, "role": member.role},
        ip_address=request.client.host if request.client else None,
    )
    return FamilyMemberOut(
        id=member.id,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=member.role,
        can_use_private_docs=(
            member.role == FamilyRole.OWNER.value or member.can_use_private_docs
        ),
        joined_at=member.joined_at,
    )


@router.delete(
    "/families/me/members/{member_id}",
    tags=["Families"],
)
def remove_family_member(
    member_id: uuid.UUID,
    request: Request,
    owner_membership: FamilyMember = Depends(require_family_owner),
    db: Session = Depends(get_db),
):
    row = db.execute(
        select(FamilyMember, User)
        .join(User, User.id == FamilyMember.user_id)
        .where(
            FamilyMember.id == member_id,
            FamilyMember.family_id == owner_membership.family_id,
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Family member not found.")

    member, user = row
    if member.id == owner_membership.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove yourself from the family vault.",
        )

    member_email = user.email
    db.delete(member)
    db.commit()

    record_activity(
        db,
        family_id=owner_membership.family_id,
        actor_user_id=owner_membership.user_id,
        action="MEMBER_REMOVED",
        details={"member_email": member_email},
        ip_address=request.client.host if request.client else None,
    )
    return {"status": "removed", "member_id": str(member_id)}


@router.post("/families/me/invitations", response_model=InvitationOut, tags=["Families"])
def invite_family_member(
    payload: InvitationCreate,
    request: Request,
    owner_membership: FamilyMember = Depends(require_family_owner),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
):
    return create_family_invitation(
        db,
        settings=settings,
        owner_membership=owner_membership,
        raw_email=payload.email,
        redirect_url=payload.redirect_url,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/families/me/invitations", response_model=list[InvitationOut], tags=["Families"])
def list_family_invitations(
    owner_membership: FamilyMember = Depends(require_family_owner),
    db: Session = Depends(get_db),
):
    stmt = (
        select(FamilyInvitation)
        .where(FamilyInvitation.family_id == owner_membership.family_id)
        .order_by(FamilyInvitation.created_at.desc())
    )
    return list(db.scalars(stmt).all())


@router.post(
    "/families/me/invitations/{invitation_id}/revoke",
    response_model=InvitationOut,
    tags=["Families"],
)
def revoke_invitation_endpoint(
    invitation_id: uuid.UUID,
    request: Request,
    owner_membership: FamilyMember = Depends(require_family_owner),
    db: Session = Depends(get_db),
):
    return revoke_family_invitation(
        db,
        owner_membership=owner_membership,
        invitation_id=invitation_id,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/invitations/pending", response_model=PendingInvitationOut, tags=["Invitations"])
def check_pending_invitation(
    claims: ClerkClaims = Depends(get_current_claims),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv, family = get_valid_pending_invitation(
        db,
        email=claims.email,
        email_verified=claims.email_verified,
    )
    if inv is None or family is None:
        return PendingInvitationOut(has_pending_invitation=False)
    return PendingInvitationOut(
        has_pending_invitation=True,
        invitation_id=inv.id,
        family_id=family.id,
        family_name=family.name,
        expires_at=inv.expires_at,
    )


@router.post("/invitations/accept", response_model=FamilyOut, tags=["Invitations"])
def accept_pending_invitation_endpoint(
    request: Request,
    claims: ClerkClaims = Depends(get_current_claims),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    family, membership = accept_family_invitation(
        db,
        current_user=current_user,
        verified_email=claims.email,
        email_verified=claims.email_verified,
        ip_address=request.client.host if request.client else None,
    )
    can_private = membership.role == FamilyRole.OWNER.value or membership.can_use_private_docs
    return FamilyOut(
        id=family.id,
        name=family.name,
        role=membership.role,
        can_use_private_docs=can_private,
    )


@router.get("/vault/bootstrap", response_model=VaultBootstrapOut, tags=["Families"])
def get_vault_bootstrap(
    membership: FamilyMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    """Return family, folders, documents (and owner members/invitations) in one round-trip."""
    family = db.scalar(select(Family).where(Family.id == membership.family_id))
    if family is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Family not found.")

    can_private = membership.role == FamilyRole.OWNER.value or membership.can_use_private_docs
    family_out = FamilyOut(
        id=family.id,
        name=family.name,
        role=membership.role,
        can_use_private_docs=can_private,
    )

    folders = list(
        db.scalars(
            select(Folder)
            .where(
                Folder.family_id == membership.family_id,
                or_(
                    Folder.visibility == DocumentVisibility.FAMILY_SHARED.value,
                    Folder.owner_id == membership.user_id,
                ),
            )
            .order_by(Folder.name.asc())
        ).all()
    )

    documents = list(
        db.scalars(
            select(Document)
            .where(
                Document.family_id == membership.family_id,
                or_(
                    Document.visibility == DocumentVisibility.FAMILY_SHARED.value,
                    Document.owner_id == membership.user_id,
                ),
            )
            .order_by(Document.created_at.desc())
        ).all()
    )

    members: list[FamilyMemberOut] = []
    invitations: list[FamilyInvitation] = []
    if membership.role == FamilyRole.OWNER.value:
        rows = db.execute(
            select(FamilyMember, User)
            .join(User, User.id == FamilyMember.user_id)
            .where(FamilyMember.family_id == membership.family_id)
            .order_by(FamilyMember.joined_at.asc())
        ).all()
        members = [
            FamilyMemberOut(
                id=member.id,
                user_id=user.id,
                email=user.email,
                full_name=user.full_name,
                role=member.role,
                can_use_private_docs=(
                    member.role == FamilyRole.OWNER.value or member.can_use_private_docs
                ),
                joined_at=member.joined_at,
            )
            for member, user in rows
        ]
        invitations = list(
            db.scalars(
                select(FamilyInvitation)
                .where(FamilyInvitation.family_id == membership.family_id)
                .order_by(FamilyInvitation.created_at.desc())
            ).all()
        )

    return VaultBootstrapOut(
        family=family_out,
        documents=documents,
        folders=folders,
        members=members,
        invitations=invitations,
    )


# --- Folders ---


@router.get("/folders", response_model=list[FolderOut], tags=["Folders"])
def list_folders(
    membership: FamilyMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Folder)
        .where(
            Folder.family_id == membership.family_id,
            or_(
                Folder.visibility == DocumentVisibility.FAMILY_SHARED.value,
                Folder.owner_id == membership.user_id,
            ),
        )
        .order_by(Folder.name.asc())
    )
    return list(db.scalars(stmt).all())


@router.post("/folders", response_model=FolderOut, status_code=status.HTTP_201_CREATED, tags=["Folders"])
def create_folder(
    payload: FolderCreate,
    membership: FamilyMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    if payload.visibility == DocumentVisibility.FAMILY_SHARED.value and membership.role != FamilyRole.OWNER.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the family owner can create shared family folders.",
        )
    if (
        payload.visibility == DocumentVisibility.PRIVATE.value
        and membership.role != FamilyRole.OWNER.value
        and not membership.can_use_private_docs
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Private document feature is not enabled for your account.",
        )
    if payload.parent_id is not None:
        get_authorized_folder(db, payload.parent_id, membership)

    folder = Folder(
        family_id=membership.family_id,
        owner_id=membership.user_id,
        parent_id=payload.parent_id,
        name=payload.name.strip(),
        visibility=payload.visibility,
    )
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return folder


@router.delete("/folders/{folder_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["Folders"])
def delete_folder(
    folder_id: uuid.UUID,
    membership: FamilyMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    folder = get_authorized_folder(db, folder_id, membership, require_owner=True)
    db.delete(folder)
    db.commit()


# --- Documents ---


@router.get("/documents", response_model=list[DocumentOut], tags=["Documents"])
def list_documents(
    visibility: VisibilityType | None = Query(default=None),
    folder_id: uuid.UUID | None = Query(default=None),
    membership: FamilyMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    conditions = [
        Document.family_id == membership.family_id,
        or_(
            Document.visibility == DocumentVisibility.FAMILY_SHARED.value,
            Document.owner_id == membership.user_id,
        ),
    ]
    if visibility == DocumentVisibility.PRIVATE.value:
        conditions.append(
            and_(
                Document.visibility == DocumentVisibility.PRIVATE.value,
                Document.owner_id == membership.user_id,
            )
        )
    elif visibility == DocumentVisibility.FAMILY_SHARED.value:
        conditions.append(Document.visibility == DocumentVisibility.FAMILY_SHARED.value)

    if (
        visibility == DocumentVisibility.PRIVATE.value
        and membership.role != FamilyRole.OWNER.value
        and not membership.can_use_private_docs
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Private document feature is not enabled for your account.",
        )

    if folder_id is not None:
        get_authorized_folder(db, folder_id, membership)
        conditions.append(Document.folder_id == folder_id)

    stmt = select(Document).where(*conditions).order_by(Document.created_at.desc())
    return list(db.scalars(stmt).all())


@router.post("/documents/upload", response_model=DocumentOut, status_code=status.HTTP_201_CREATED, tags=["Documents"])
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    visibility: VisibilityType = Form(default="PRIVATE"),
    folder_id: uuid.UUID | None = Form(default=None),
    membership: FamilyMember = Depends(get_current_membership),
    storage: B2StorageService = Depends(get_storage_service),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
):
    if (
        visibility == DocumentVisibility.PRIVATE.value
        and membership.role != FamilyRole.OWNER.value
        and not membership.can_use_private_docs
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Private document feature is not enabled for your account.",
        )

    if folder_id is not None:
        get_authorized_folder(db, folder_id, membership)

    content = await file.read()
    declared_mime = (file.content_type or "").lower()
    ext = validate_upload(content, declared_mime, settings.max_upload_size_bytes)
    safe_name = sanitize_filename(file.filename or "document")
    object_key = storage.generate_object_key(membership.family_id, ext)

    try:
        storage.upload_bytes(object_key, content, declared_mime)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to store document in private cloud storage.",
        ) from exc

    doc = Document(
        family_id=membership.family_id,
        owner_id=membership.user_id,
        folder_id=folder_id,
        original_filename=safe_name,
        storage_object_key=object_key,
        visibility=visibility,
        mime_type=declared_mime,
        file_size=len(content),
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    record_activity(
        db,
        family_id=membership.family_id,
        actor_user_id=membership.user_id,
        document_id=doc.id,
        action="DOCUMENT_UPLOADED",
        details={"filename": safe_name, "visibility": visibility, "file_size": len(content)},
        ip_address=request.client.host if request.client else None,
    )
    return doc


@router.get("/documents/{document_id}/download-url", response_model=DownloadUrlOut, tags=["Documents"])
def get_document_download_url(
    document_id: uuid.UUID,
    request: Request,
    membership: FamilyMember = Depends(get_current_membership),
    storage: B2StorageService = Depends(get_storage_service),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(db, document_id, membership)
    url = storage.create_presigned_download_url(
        doc.storage_object_key,
        doc.original_filename,
        expires_in=settings.b2_presigned_url_expiry_seconds,
    )
    record_activity(
        db,
        family_id=membership.family_id,
        actor_user_id=membership.user_id,
        document_id=doc.id,
        action="DOCUMENT_ACCESSED",
        details={"filename": doc.original_filename},
        ip_address=request.client.host if request.client else None,
    )
    return DownloadUrlOut(
        document_id=doc.id,
        original_filename=doc.original_filename,
        mime_type=doc.mime_type,
        download_url=url,
        expires_in_seconds=settings.b2_presigned_url_expiry_seconds,
    )


@router.patch("/documents/{document_id}", response_model=DocumentOut, tags=["Documents"])
def update_document(
    document_id: uuid.UUID,
    payload: DocumentUpdate,
    request: Request,
    membership: FamilyMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(db, document_id, membership, require_owner=True)

    if payload.original_filename is not None:
        doc.original_filename = sanitize_filename(payload.original_filename)
    if "folder_id" in payload.model_fields_set:
        if payload.folder_id is not None:
            get_authorized_folder(db, payload.folder_id, membership)
        doc.folder_id = payload.folder_id
    if payload.visibility is not None:
        doc.visibility = payload.visibility

    db.commit()
    db.refresh(doc)

    record_activity(
        db,
        family_id=membership.family_id,
        actor_user_id=membership.user_id,
        document_id=doc.id,
        action="DOCUMENT_UPDATED",
        details={"visibility": doc.visibility, "filename": doc.original_filename},
        ip_address=request.client.host if request.client else None,
    )
    return doc


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["Documents"])
def delete_document(
    document_id: uuid.UUID,
    request: Request,
    membership: FamilyMember = Depends(get_current_membership),
    storage: B2StorageService = Depends(get_storage_service),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(db, document_id, membership, require_owner=True)
    storage.delete_object(doc.storage_object_key)
    filename = doc.original_filename
    db.delete(doc)
    db.commit()

    record_activity(
        db,
        family_id=membership.family_id,
        actor_user_id=membership.user_id,
        action="DOCUMENT_DELETED",
        details={"filename": filename},
        ip_address=request.client.host if request.client else None,
    )


# --- Activity Logs ---


@router.get("/activity", response_model=list[ActivityLogOut], tags=["Activity"])
def list_activity_logs(
    limit: int = Query(default=50, ge=1, le=200),
    membership: FamilyMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    stmt = (
        select(ActivityLog)
        .where(ActivityLog.family_id == membership.family_id)
        .order_by(ActivityLog.created_at.desc())
        .limit(limit)
    )
    return list(db.scalars(stmt).all())
