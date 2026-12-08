from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.clarification import (
    AnswerCreateRequest,
    AnswerResponse,
    QuestionResponse,
    QuestionUpdateRequest,
)
from app.schemas.project import AuthenticatedUser
from app.services.access_service import get_current_user
from app.services.clarification_service import ClarificationService

router = APIRouter(prefix="/questions", tags=["questions"])


@router.post("/{question_id}/answer", response_model=AnswerResponse, status_code=status.HTTP_201_CREATED)
def submit_question_answer(
    question_id: UUID,
    payload: AnswerCreateRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AnswerResponse:
    found = ClarificationService.get_question_for_user(
        db=db,
        question_id=question_id,
        user_id=current_user.user_id,
    )
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found or you do not have access to it.",
        )

    question, project = found
    answer = ClarificationService.record_answer(
        db=db,
        question=question,
        project=project,
        answer_text=payload.answer_text,
    )
    return AnswerResponse.model_validate(answer)


@router.patch("/{question_id}", response_model=QuestionResponse)
def update_question(
    question_id: UUID,
    payload: QuestionUpdateRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> QuestionResponse:
    found = ClarificationService.get_question_for_user(
        db=db,
        question_id=question_id,
        user_id=current_user.user_id,
    )
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Question not found or you do not have access to it.",
        )

    question, project = found
    ClarificationService.update_question(db=db, question=question, payload=payload)

    refreshed_list = ClarificationService.build_question_list_response(
        db=db,
        project_id=project.project_id,
    )
    updated = next(q for q in refreshed_list.questions if q.question_id == question_id)
    return updated
