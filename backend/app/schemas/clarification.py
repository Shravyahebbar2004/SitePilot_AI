from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.analysis import AnalysisResponse, PriorityLevel

QuestionStatus = Literal["open", "answered", "dismissed"]


class AnswerCreateRequest(BaseModel):
    answer_text: str = Field(..., min_length=1, max_length=4000)

    @field_validator("answer_text")
    @classmethod
    def validate_non_blank_answer(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Client answer cannot be empty.")
        return cleaned


class QuestionUpdateRequest(BaseModel):
    question_text: str | None = Field(default=None, min_length=3, max_length=1000)
    priority: PriorityLevel | None = None
    status: QuestionStatus | None = None

    @field_validator("question_text")
    @classmethod
    def clean_question_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Question text must be at least 3 characters.")
        return cleaned


class AnswerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    answer_id: UUID
    question_id: UUID
    answer_text: str
    answered_at: datetime


class QuestionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    question_id: UUID
    project_id: UUID
    related_requirement_id: UUID | None = None
    related_requirement_item: str | None = None
    related_requirement_status: str | None = None
    question_text: str
    priority: PriorityLevel
    status: QuestionStatus
    created_at: datetime
    answers: list[AnswerResponse] = Field(default_factory=list)


class QuestionListResponse(BaseModel):
    project_id: UUID
    total: int
    open_count: int
    answered_count: int
    questions: list[QuestionResponse]


class ReanalyzeResponse(BaseModel):
    project_id: UUID
    updated_requirement_ids: list[UUID]
    newly_attached_answers: int
    analysis: AnalysisResponse
    questions: QuestionListResponse
