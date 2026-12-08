from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

RequirementStatus = Literal[
    "confirmed",
    "missing",
    "ambiguous",
    "potential_conflict",
    "flagged_review",
]

RequirementCategory = Literal[
    "objective",
    "audience",
    "page",
    "feature",
    "content",
    "constraint",
    "date",
    "responsibility",
    "decision",
    "general",
]

PriorityLevel = Literal["high", "medium", "low"]

WebsiteContext = Literal[
    "business_portfolio",
    "restaurant",
    "salon_service",
    "catalogue_ecommerce",
    "other",
]


class ExtractedRequirementCandidate(BaseModel):
    """Raw structured requirement candidate produced by the AI intelligence layer."""

    item: str = Field(..., min_length=1, max_length=500)
    category: RequirementCategory = "general"
    status: Literal["confirmed", "missing", "ambiguous", "potential_conflict"]
    explanation: str = Field(..., min_length=1, max_length=1000)
    priority: PriorityLevel = "medium"
    evidence_quote: str | None = Field(default=None, max_length=1000)
    conflicting_quote: str | None = Field(default=None, max_length=1000)


class AIExtractionResult(BaseModel):
    """Structured JSON output expected from the AI provider."""

    project_type: WebsiteContext = "other"
    project_type_label: str = Field(..., min_length=1, max_length=120)
    stated_objective: str = Field(..., min_length=1, max_length=600)
    requirements: list[ExtractedRequirementCandidate] = Field(default_factory=list)


class EvidenceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    evidence_id: UUID
    requirement_id: UUID
    source_type: str
    source_text: str
    source_reference: str | None = None
    is_verified: bool
    created_at: datetime


class RequirementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    requirement_id: UUID
    project_id: UUID
    item: str
    category: str
    status: str
    explanation: str | None = None
    priority: str
    created_at: datetime
    evidence_items: list[EvidenceResponse] = Field(default_factory=list)


class AnalysisMetadata(BaseModel):
    provider: str
    model: str
    prompt_version: str
    analyzed_at: datetime


class ClassificationCounts(BaseModel):
    confirmed: int = 0
    ambiguous: int = 0
    missing: int = 0
    potential_conflict: int = 0
    flagged_review: int = 0


class ValidationWarning(BaseModel):
    requirement_id: UUID | None = None
    item: str
    code: str
    message: str


class RequirementUpdateRequest(BaseModel):
    """Human review / correction payload (Section 8.1 & Section 12)."""

    item: str | None = Field(default=None, min_length=1, max_length=500)
    category: RequirementCategory | None = None
    status: RequirementStatus | None = None
    explanation: str | None = Field(default=None, max_length=1500)
    priority: PriorityLevel | None = None
    review_note: str | None = Field(default=None, max_length=1000)


class AnalysisResponse(BaseModel):
    project_id: UUID
    project_type: str | None = None
    project_type_label: str | None = None
    stated_objective: str | None = None
    status: str
    counts: ClassificationCounts
    requirements: list[RequirementResponse]
    validation_warnings: list[ValidationWarning] = Field(default_factory=list)
    metadata: AnalysisMetadata | None = None
