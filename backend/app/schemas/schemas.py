import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


VisibilityType = Literal["PRIVATE", "FAMILY_SHARED"]
RoleType = Literal["OWNER", "MEMBER"]


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str


class FamilyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)


class FamilyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    role: RoleType
    can_use_private_docs: bool


class FamilyMemberOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    email: str
    full_name: str
    role: RoleType
    can_use_private_docs: bool
    joined_at: datetime


class MemberPrivateAccessUpdate(BaseModel):
    can_use_private_docs: bool


class MemberRoleUpdate(BaseModel):
    role: Literal["OWNER", "MEMBER"]


class InvitationCreate(BaseModel):
    email: str = Field(min_length=5, max_length=320)
    redirect_url: str | None = None


class InvitationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    family_id: uuid.UUID
    email: str
    status: str
    created_at: datetime
    expires_at: datetime
    accepted_at: datetime | None = None
    delivery_mode: str = "emailed"


class PendingInvitationOut(BaseModel):
    has_pending_invitation: bool
    invitation_id: uuid.UUID | None = None
    family_id: uuid.UUID | None = None
    family_name: str | None = None
    expires_at: datetime | None = None


class FolderCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    parent_id: uuid.UUID | None = None
    visibility: VisibilityType = "PRIVATE"


class FolderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    family_id: uuid.UUID
    owner_id: uuid.UUID
    parent_id: uuid.UUID | None
    name: str
    visibility: VisibilityType
    created_at: datetime


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    family_id: uuid.UUID
    owner_id: uuid.UUID
    folder_id: uuid.UUID | None
    original_filename: str
    visibility: VisibilityType
    mime_type: str
    file_size: int
    created_at: datetime
    updated_at: datetime


class DocumentUpdate(BaseModel):
    original_filename: str | None = Field(default=None, min_length=1, max_length=255)
    folder_id: uuid.UUID | None = None
    visibility: VisibilityType | None = None


class DownloadUrlOut(BaseModel):
    document_id: uuid.UUID
    original_filename: str
    mime_type: str
    download_url: str
    expires_in_seconds: int


class ActivityLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    family_id: uuid.UUID
    actor_user_id: uuid.UUID | None
    document_id: uuid.UUID | None
    action: str
    details: dict | None
    created_at: datetime


class VaultBootstrapOut(BaseModel):
    family: FamilyOut
    documents: list[DocumentOut]
    folders: list[FolderOut]
    members: list[FamilyMemberOut] = []
    invitations: list[InvitationOut] = []
