from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

ApprovalStatus = Literal["draft", "in_review", "approved"]


class BriefScopeItem(BaseModel):
    item: str = Field(..., min_length=1, max_length=500)
    category: str = Field(default="general", max_length=64)
    evidence_summary: str = Field(default="", max_length=1000)


class BriefPendingItem(BaseModel):
    item: str = Field(..., min_length=1, max_length=500)
    status: str = Field(..., max_length=32)
    priority: str = Field(default="medium", max_length=16)
    reason: str = Field(default="", max_length=1000)


class DeliverableItem(BaseModel):
    label: str = Field(..., min_length=1, max_length=300)
    checked: bool = False
    source: str = Field(default="confirmed", max_length=64)


class BriefContent(BaseModel):
    title: str = Field(..., min_length=1, max_length=240)
    overview: str = Field(..., min_length=1, max_length=4000)
    project_type: str | None = Field(default=None, max_length=120)
    confirmed_scope: list[BriefScopeItem] = Field(default_factory=list)
    to_be_confirmed: list[BriefPendingItem] = Field(default_factory=list)
    deliverables_checklist: list[DeliverableItem] = Field(default_factory=list)
    unresolved_conflicts: list[str] = Field(default_factory=list)
    team_notes: str = Field(default="", max_length=4000)


class BriefUpdateRequest(BaseModel):
    content: BriefContent | None = None
    approval_status: ApprovalStatus | None = None


class BriefVersionSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    brief_id: UUID
    version: int
    approval_status: ApprovalStatus
    updated_at: datetime


class BriefResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    brief_id: UUID
    project_id: UUID
    version: int
    content: BriefContent
    approval_status: ApprovalStatus
    updated_at: datetime


class ProjectBriefStateResponse(BaseModel):
    project_id: UUID
    latest_brief: BriefResponse | None = None
    versions: list[BriefVersionSummary] = Field(default_factory=list)
