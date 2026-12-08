from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class AuthenticatedUser(BaseModel):
    user_id: UUID
    email: str | None = None


class ClientSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    client_id: UUID
    name: str
    contact: str | None = None
    business_type: str | None = None


class ProjectCreateRequest(BaseModel):
    business_name: str | None = Field(default=None, max_length=200)
    contact: str | None = Field(default=None, max_length=200)
    business_type: str | None = Field(default=None, max_length=120)
    project_type: str | None = Field(default=None, max_length=120)
    original_request: str = Field(..., min_length=1, max_length=15000)

    @field_validator("original_request")
    @classmethod
    def validate_non_blank_request(cls, value: str) -> str:
        # Preserve original wording verbatim; only reject whitespace-only input.
        if not value.strip():
            raise ValueError("Original client request cannot be empty or whitespace only.")
        return value

    @field_validator("business_name", "contact", "business_type", "project_type", mode="before")
    @classmethod
    def clean_optional_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None


class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    project_id: UUID
    client_id: UUID | None = None
    original_request: str
    project_type: str | None = None
    status: str
    created_at: datetime
    updated_at: datetime
    client: ClientSummary | None = None


class ProjectListResponse(BaseModel):
    projects: list[ProjectResponse]
    total: int


class HealthResponse(BaseModel):
    status: str
    service: str
    database: str
    database_detail: str
    auth_configured: bool
    ai_configured: bool
