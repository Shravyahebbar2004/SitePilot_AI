from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from app.models.entities import Evidence, Project, Requirement
from app.schemas.analysis import (
    ClassificationCounts,
    RequirementCreateRequest,
    RequirementUpdateRequest,
    ValidationWarning,
)
from app.services.validation_service import ValidationPipelineResult

STATUS_ORDER = {
    "flagged_review": 0,
    "potential_conflict": 1,
    "confirmed": 2,
    "ambiguous": 3,
    "missing": 4,
}

PRIORITY_ORDER = {"high": 0, "medium": 1, "low": 2}


class RequirementService:
    """Store, validate, update, and retrieve requirement records and linked evidence."""

    @staticmethod
    def save_validated_requirements(
        db: Session,
        project: Project,
        validated: ValidationPipelineResult,
        commit: bool = True,
    ) -> tuple[list[Requirement], list[ValidationWarning]]:
        # Replace previous extraction candidates in ONE batch (no per-row flushes)
        # so cross-region serverless latency stays minimal.
        db.execute(delete(Requirement).where(Requirement.project_id == project.project_id))

        if not project.project_type or project.project_type == "other":
            project.project_type = validated.project_type
        project.status = "analyzed"

        now = datetime.now(timezone.utc)
        item_to_id: dict[str, UUID] = {}
        created_requirements: list[Requirement] = []

        for candidate in validated.requirements:
            req_id = uuid4()
            req = Requirement(
                requirement_id=req_id,
                project_id=project.project_id,
                item=candidate.item,
                category=candidate.category,
                status=candidate.status,
                explanation=candidate.explanation,
                priority=candidate.priority,
                created_at=now,
            )
            ev_objects: list[Evidence] = []
            for ev in candidate.evidence_items:
                ev_objects.append(
                    Evidence(
                        evidence_id=uuid4(),
                        requirement_id=req_id,
                        source_type=ev.source_type,
                        source_text=ev.source_text,
                        source_reference=ev.source_reference,
                        is_verified=ev.is_verified,
                        created_at=now,
                    )
                )
            req.evidence_items = ev_objects
            db.add(req)
            item_to_id[candidate.item] = req_id
            created_requirements.append(req)

        if commit:
            db.commit()
        else:
            # Flush requirements + evidence in one batch before inserting FK-linked questions
            db.flush()

        created_requirements.sort(
            key=lambda r: (
                STATUS_ORDER.get(r.status, 99),
                PRIORITY_ORDER.get(r.priority, 99),
                r.created_at,
            )
        )

        attached_warnings = [
            ValidationWarning(
                requirement_id=item_to_id.get(w.item),
                item=w.item,
                code=w.code,
                message=w.message,
            )
            for w in validated.warnings
        ]
        return created_requirements, attached_warnings

    @staticmethod
    def list_requirements(db: Session, project_id: UUID) -> list[Requirement]:
        stmt = (
            select(Requirement)
            .options(selectinload(Requirement.evidence_items))
            .where(Requirement.project_id == project_id)
        )
        items = list(db.scalars(stmt).all())
        items.sort(
            key=lambda r: (
                STATUS_ORDER.get(r.status, 99),
                PRIORITY_ORDER.get(r.priority, 99),
                r.created_at,
            )
        )
        return items

    @staticmethod
    def get_requirement(
        db: Session,
        project_id: UUID,
        requirement_id: UUID,
    ) -> Requirement | None:
        stmt = (
            select(Requirement)
            .options(selectinload(Requirement.evidence_items))
            .where(
                Requirement.project_id == project_id,
                Requirement.requirement_id == requirement_id,
            )
        )
        return db.scalars(stmt).first()

    @staticmethod
    def create_manual_requirement(
        db: Session,
        project_id: UUID,
        payload: RequirementCreateRequest,
        reviewer_email: str | None = None,
    ) -> Requirement:
        req = Requirement(
            project_id=project_id,
            item=payload.item.strip(),
            category=payload.category,
            status=payload.status,
            explanation=payload.explanation.strip(),
            priority=payload.priority,
        )
        db.add(req)
        db.flush()

        if payload.source_note and payload.source_note.strip():
            note_text = payload.source_note.strip()
        elif payload.status == "confirmed":
            note_text = "Added manually and confirmed by Right Click team member."
        else:
            note_text = None

        if note_text:
            reviewer_label = f"Human review ({reviewer_email})" if reviewer_email else "Human review"
            db.add(
                Evidence(
                    requirement_id=req.requirement_id,
                    source_type="human_review",
                    source_text=note_text,
                    source_reference=reviewer_label,
                    is_verified=True,
                )
            )

        db.commit()
        refreshed = RequirementService.get_requirement(
            db=db,
            project_id=project_id,
            requirement_id=req.requirement_id,
        )
        assert refreshed is not None
        return refreshed

    @staticmethod
    def update_requirement(
        db: Session,
        requirement: Requirement,
        payload: RequirementUpdateRequest,
        reviewer_email: str | None = None,
    ) -> Requirement:
        if payload.item is not None:
            requirement.item = payload.item.strip()
        if payload.category is not None:
            requirement.category = payload.category
        if payload.explanation is not None:
            requirement.explanation = payload.explanation.strip()
        if payload.priority is not None:
            requirement.priority = payload.priority

        status_changed = payload.status is not None and payload.status != requirement.status
        if payload.status is not None:
            requirement.status = payload.status

        # Record human review audit trail when a team member confirms or leaves a review note.
        if payload.review_note or (status_changed and payload.status == "confirmed"):
            note_text = (
                payload.review_note.strip()
                if payload.review_note and payload.review_note.strip()
                else f"Reviewed and marked '{requirement.status}' by Right Click team member."
            )
            reviewer_label = f"Human review ({reviewer_email})" if reviewer_email else "Human review"
            db.add(
                Evidence(
                    requirement_id=requirement.requirement_id,
                    source_type="human_review",
                    source_text=note_text,
                    source_reference=reviewer_label,
                    is_verified=True,
                )
            )

        db.commit()
        refreshed = RequirementService.get_requirement(
            db=db,
            project_id=requirement.project_id,
            requirement_id=requirement.requirement_id,
        )
        assert refreshed is not None
        return refreshed

    @staticmethod
    def build_warnings_from_saved(requirements: list[Requirement]) -> list[ValidationWarning]:
        warnings: list[ValidationWarning] = []
        for req in requirements:
            if req.status == "flagged_review":
                unverified = [ev for ev in req.evidence_items if not ev.is_verified]
                if unverified:
                    warnings.append(
                        ValidationWarning(
                            requirement_id=req.requirement_id,
                            item=req.item,
                            code="UNVERIFIED_EVIDENCE",
                            message=(
                                f"'{req.item}' cited \"{unverified[0].source_text}\", which was not "
                                f"verified in the source text. Review required before confirming."
                            ),
                        )
                    )
                else:
                    warnings.append(
                        ValidationWarning(
                            requirement_id=req.requirement_id,
                            item=req.item,
                            code="MISSING_EVIDENCE",
                            message=(
                                f"'{req.item}' has no verified source quotation and is flagged for "
                                f"human review."
                            ),
                        )
                    )
            elif req.status == "potential_conflict":
                verified_count = sum(1 for ev in req.evidence_items if ev.is_verified)
                if verified_count < 2:
                    warnings.append(
                        ValidationWarning(
                            requirement_id=req.requirement_id,
                            item=req.item,
                            code="INCOMPLETE_CONFLICT_EVIDENCE",
                            message=(
                                f"Potential conflict '{req.item}' has {verified_count} verified "
                                f"source statement(s); verify both conflicting statements."
                            ),
                        )
                    )
        return warnings

    @staticmethod
    def compute_counts(requirements: list[Requirement]) -> ClassificationCounts:
        counts = {
            "confirmed": 0,
            "ambiguous": 0,
            "missing": 0,
            "potential_conflict": 0,
            "flagged_review": 0,
        }
        for req in requirements:
            if req.status in counts:
                counts[req.status] += 1
        return ClassificationCounts(**counts)
