import re
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.analysis import (
    AnalysisResponse,
    RequirementCreateRequest,
    RequirementResponse,
    RequirementUpdateRequest,
)
from app.schemas.brief import (
    BriefResponse,
    BriefUpdateRequest,
    ProjectBriefStateResponse,
)
from app.schemas.clarification import QuestionListResponse, ReanalyzeResponse
from app.schemas.project import (
    AuthenticatedUser,
    ProjectCreateRequest,
    ProjectListResponse,
    ProjectResponse,
)
from app.services.access_service import get_current_user
from app.services.ai_service import AIProviderError, AIServiceAdapter, get_ai_adapter
from app.services.brief_service import BriefService
from app.services.clarification_service import ClarificationService
from app.services.project_service import ProjectService
from app.services.requirement_service import RequirementService
from app.services.validation_service import ValidationService

router = APIRouter(prefix="/projects", tags=["projects"])


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreateRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ProjectResponse:
    project = ProjectService.create_project(db=db, user_id=current_user.user_id, payload=payload)
    return ProjectResponse.model_validate(project)


@router.get("", response_model=ProjectListResponse)
def list_projects(
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ProjectListResponse:
    projects = ProjectService.list_projects(db=db, user_id=current_user.user_id)
    return ProjectListResponse(
        projects=[ProjectResponse.model_validate(item) for item in projects],
        total=len(projects),
    )


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ProjectResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )
    return ProjectResponse.model_validate(project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    deleted = ProjectService.delete_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{project_id}/analyze", response_model=AnalysisResponse)
async def analyze_project(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
    ai_adapter: AIServiceAdapter = Depends(get_ai_adapter),
) -> AnalysisResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )

    try:
        extraction, metadata = await ai_adapter.extract_requirements(
            original_request=project.original_request,
            business_name=project.client.name if project.client else None,
            business_type=project.project_type
            or (project.client.business_type if project.client else None),
        )
    except AIProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI adapter error ({exc.__class__.__name__}): {str(exc)[:260]}",
        ) from exc

    try:
        # Deterministic Validation & Assumption Guard + Context Gap Rules (Milestone 3)
        validated = ValidationService.validate_and_enrich(
            extraction=extraction,
            original_request=project.original_request,
            explicit_project_type=project.project_type,
        )

        saved_requirements, warnings = RequirementService.save_validated_requirements(
            db=db,
            project=project,
            validated=validated,
            commit=False,
        )
        # Single atomic commit for requirements, evidence, and clarification questions
        ClarificationService.generate_questions_for_project(
            db=db,
            project_id=project.project_id,
            requirements=saved_requirements,
            preserve_answered=False,
            return_list=False,
        )
        counts = RequirementService.compute_counts(saved_requirements)

        return AnalysisResponse(
            project_id=project.project_id,
            project_type=project.project_type,
            project_type_label=validated.project_type_label,
            stated_objective=validated.stated_objective,
            status=project.status,
            counts=counts,
            requirements=[RequirementResponse.model_validate(req) for req in saved_requirements],
            validation_warnings=warnings,
            metadata=metadata,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Analysis persistence error ({exc.__class__.__name__}): {str(exc)[:260]}",
        ) from exc


@router.get("/{project_id}/requirements", response_model=AnalysisResponse)
def get_project_requirements(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AnalysisResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )

    requirements = RequirementService.list_requirements(db=db, project_id=project.project_id)
    counts = RequirementService.compute_counts(requirements)
    warnings = RequirementService.build_warnings_from_saved(requirements)

    return AnalysisResponse(
        project_id=project.project_id,
        project_type=project.project_type,
        status=project.status,
        counts=counts,
        requirements=[RequirementResponse.model_validate(req) for req in requirements],
        validation_warnings=warnings,
        metadata=None,
    )


@router.post(
    "/{project_id}/requirements",
    response_model=RequirementResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_project_requirement(
    project_id: UUID,
    payload: RequirementCreateRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> RequirementResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )

    created = RequirementService.create_manual_requirement(
        db=db,
        project_id=project.project_id,
        payload=payload,
        reviewer_email=current_user.email,
    )
    return RequirementResponse.model_validate(created)


@router.patch("/{project_id}/requirements/{requirement_id}", response_model=RequirementResponse)
def update_project_requirement(
    project_id: UUID,
    requirement_id: UUID,
    payload: RequirementUpdateRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> RequirementResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )

    requirement = RequirementService.get_requirement(
        db=db,
        project_id=project.project_id,
        requirement_id=requirement_id,
    )
    if requirement is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Requirement not found in this project.",
        )

    updated = RequirementService.update_requirement(
        db=db,
        requirement=requirement,
        payload=payload,
        reviewer_email=current_user.email,
    )
    return RequirementResponse.model_validate(updated)


@router.get("/{project_id}/questions", response_model=QuestionListResponse)
def list_project_questions(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> QuestionListResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )

    return ClarificationService.build_question_list_response(db=db, project_id=project.project_id)


@router.post("/{project_id}/questions/generate", response_model=QuestionListResponse)
def regenerate_project_questions(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> QuestionListResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )

    requirements = RequirementService.list_requirements(db=db, project_id=project.project_id)
    ClarificationService.generate_questions_for_project(
        db=db,
        project_id=project.project_id,
        requirements=requirements,
        preserve_answered=True,
    )
    return ClarificationService.build_question_list_response(db=db, project_id=project.project_id)


@router.post("/{project_id}/reanalyze", response_model=ReanalyzeResponse)
def reanalyze_project(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ReanalyzeResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )

    updated_ids, newly_attached = ClarificationService.revalidate_project_from_answers(
        db=db,
        project=project,
    )

    requirements = RequirementService.list_requirements(db=db, project_id=project.project_id)
    counts = RequirementService.compute_counts(requirements)
    warnings = RequirementService.build_warnings_from_saved(requirements)
    questions_response = ClarificationService.build_question_list_response(
        db=db,
        project_id=project.project_id,
    )

    analysis_response = AnalysisResponse(
        project_id=project.project_id,
        project_type=project.project_type,
        status=project.status,
        counts=counts,
        requirements=[RequirementResponse.model_validate(req) for req in requirements],
        validation_warnings=warnings,
        metadata=None,
    )

    return ReanalyzeResponse(
        project_id=project.project_id,
        updated_requirement_ids=updated_ids,
        newly_attached_answers=newly_attached,
        analysis=analysis_response,
        questions=questions_response,
    )


@router.get("/{project_id}/brief", response_model=ProjectBriefStateResponse)
def get_project_brief(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ProjectBriefStateResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )
    return BriefService.get_brief_state(db=db, project_id=project.project_id)


@router.post("/{project_id}/brief", response_model=BriefResponse, status_code=status.HTTP_201_CREATED)
def generate_project_brief(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> BriefResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )

    brief = BriefService.generate_brief_version(db=db, project=project)
    return BriefResponse.model_validate(brief)


@router.patch("/{project_id}/brief", response_model=BriefResponse)
def update_project_brief(
    project_id: UUID,
    payload: BriefUpdateRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> BriefResponse:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )

    updated = BriefService.update_latest_brief(db=db, project=project, payload=payload)
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No brief version exists yet. Generate a brief first.",
        )
    return BriefResponse.model_validate(updated)


@router.get("/{project_id}/export")
def export_project_brief(
    project_id: UUID,
    format: Literal["pdf", "markdown"] = Query(default="pdf"),
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    project = ProjectService.get_project(
        db=db,
        user_id=current_user.user_id,
        project_id=project_id,
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have access to it.",
        )

    versions = BriefService.list_brief_versions(db=db, project_id=project.project_id)
    brief = versions[0] if versions else BriefService.generate_brief_version(db=db, project=project)

    safe_name = re.sub(
        r"[^a-zA-Z0-9_-]+",
        "-",
        (project.client.name if project.client else "website-project"),
    ).strip("-").lower() or "website-project"

    if format == "markdown":
        md_text = BriefService.render_brief_markdown(project=project, brief=brief)
        filename = f"rightclick-ai-brief-{safe_name}-v{brief.version}.md"
        return Response(
            content=md_text.encode("utf-8"),
            media_type="text/markdown; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    pdf_bytes = BriefService.render_brief_pdf(project=project, brief=brief)
    filename = f"rightclick-ai-brief-{safe_name}-v{brief.version}.pdf"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
