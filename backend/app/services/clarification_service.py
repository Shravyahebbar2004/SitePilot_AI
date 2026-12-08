from __future__ import annotations

from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from app.models.entities import Answer, Evidence, Project, Question, Requirement
from app.schemas.clarification import (
    AnswerResponse,
    QuestionListResponse,
    QuestionResponse,
    QuestionUpdateRequest,
)

PRIORITY_ORDER = {"high": 0, "medium": 1, "low": 2}
STATUS_ORDER = {"open": 0, "answered": 1, "dismissed": 2}
MAX_GENERATED_QUESTIONS = 10


def _draft_plain_language_question(req: Requirement) -> str:
    """Drafts a concise, client-friendly question strictly grounded in one open requirement."""
    item_lower = req.item.lower()
    quotes = [ev.source_text for ev in req.evidence_items if ev.is_verified]

    if req.status == "potential_conflict":
        if len(quotes) >= 2:
            return (
                f"Your request mentions both \"{quotes[0]}\" and \"{quotes[1]}\" — "
                f"how should {req.item.lower()} work?"
            )
        return (
            f"There appears to be a conflict regarding {req.item.lower()} — "
            f"which rule should apply?"
        )

    if req.status == "flagged_review":
        return (
            f"To confirm scope: do you actually need {req.item.lower()} on the website, "
            f"and if so, how should it work?"
        )

    # Specific plain-language templates aligned with Section 10.3 wireframes & Section 13 scenarios
    if any(k in item_lower for k in ("checkout", "online purchasing", "catalogue", "catalog", "buy online")):
        return "Should customers place orders directly on the website, or only browse products as a catalogue?"
    if "payment" in item_lower:
        return "How should customers pay (e.g., card, UPI, cash on delivery, invoice, or no online payment)?"
    if any(k in item_lower for k in ("inventory", "update product", "manage product")):
        return "Who will add new products and update prices or stock after launch?"
    if any(k in item_lower for k in ("delivery", "shipping", "pickup")):
        return "Do you need delivery/shipping options, local pickup, or both — and which areas do you serve?"
    if any(k in item_lower for k in ("categor", "catalogue size", "catalog size")):
        return "What product categories and roughly how many products should be listed at launch?"
    if any(k in item_lower for k in ("booking", "reservation", "appointment")):
        return "Should customers book time slots directly online, or send a booking request via form, phone, or WhatsApp?"
    if "menu" in item_lower:
        return "Should the menu be editable web pages or a downloadable PDF, and who will update items and prices?"
    if any(k in item_lower for k in ("contact", "reach")):
        return "How should customers contact you (contact form, phone number, email, WhatsApp, or all of these)?"
    if any(k in item_lower for k in ("page", "sitemap")):
        return "Which pages do you want on the website (e.g., Home, About, Products/Services, Contact)?"
    if any(k in item_lower for k in ("timeline", "deadline", "launch", "date")):
        return "What is your target launch date or expected completion timeline?"
    if any(k in item_lower for k in ("content", "photo", "imagery", "media", "copy")):
        return "Will you provide the website text, logo, and photos, or do you need Right Click to help prepare them?"
    if any(k in item_lower for k in ("hours", "location", "address")):
        return "Which location details, opening hours, or map links should be displayed?"
    if any(k in item_lower for k in ("cancellation", "deposit")):
        return "Do you require an upfront deposit or a cancellation/rescheduling policy for bookings?"
    if any(k in item_lower for k in ("modern", "clean", "simple", "professional", "design", "style")):
        quote_hint = f' "{quotes[0]}"' if quotes else ""
        return (
            f"You mentioned{quote_hint} — do you have 1–2 example websites, colours, "
            f"or a visual style you like?"
        )

    if req.status == "ambiguous":
        if quotes:
            return (
                f"You mentioned \"{quotes[0]}\" — could you clarify what you expect for "
                f"{req.item.lower()}?"
            )
        return f"Could you clarify the specific details you expect for {req.item.lower()}?"

    # Default for missing items
    return f"Could you clarify your preference or decision for {req.item.lower()}?"


class ClarificationService:
    """Create prioritized clarification questions, store answer history, and revalidate requirements."""

    @staticmethod
    def generate_questions_for_project(
        db: Session,
        project_id: UUID,
        requirements: list[Requirement],
        preserve_answered: bool = True,
        return_list: bool = True,
    ) -> list[Question]:
        if preserve_answered:
            # Remove only open/unanswered questions before regenerating
            existing_open_stmt = (
                select(Question)
                .options(selectinload(Question.answers))
                .where(Question.project_id == project_id)
            )
            existing_questions = list(db.scalars(existing_open_stmt).all())
            answered_req_ids: set[UUID] = set()
            for q in existing_questions:
                if q.answers or q.status == "answered":
                    if q.related_requirement_id:
                        answered_req_ids.add(q.related_requirement_id)
                else:
                    db.delete(q)
        else:
            db.execute(delete(Question).where(Question.project_id == project_id))
            answered_req_ids = set()

        open_requirements = [
            req
            for req in requirements
            if req.status in ("potential_conflict", "flagged_review", "ambiguous", "missing")
            and req.requirement_id not in answered_req_ids
        ]

        # Prioritize highest-impact items first to prevent over-questioning (Section 12)
        open_requirements.sort(
            key=lambda r: (
                PRIORITY_ORDER.get(r.priority, 99),
                0
                if r.status == "potential_conflict"
                else 1
                if r.status == "flagged_review"
                else 2
                if r.status == "ambiguous"
                else 3,
            )
        )

        seen_texts: set[str] = set()
        new_questions: list[Question] = []
        for req in open_requirements[:MAX_GENERATED_QUESTIONS]:
            q_text = _draft_plain_language_question(req)
            norm = q_text.lower().strip()
            if norm in seen_texts:
                continue
            seen_texts.add(norm)
            q_obj = Question(
                project_id=project_id,
                related_requirement_id=req.requirement_id,
                question_text=q_text,
                priority=req.priority,
                status="open",
            )
            db.add(q_obj)
            new_questions.append(q_obj)

        db.commit()
        if not return_list:
            return new_questions
        return ClarificationService.list_question_models(db=db, project_id=project_id)

    @staticmethod
    def list_question_models(db: Session, project_id: UUID) -> list[Question]:
        stmt = (
            select(Question)
            .options(selectinload(Question.answers))
            .where(Question.project_id == project_id)
        )
        questions = list(db.scalars(stmt).all())
        for q in questions:
            q.answers.sort(key=lambda a: a.answered_at)
        questions.sort(
            key=lambda q: (
                STATUS_ORDER.get(q.status, 99),
                PRIORITY_ORDER.get(q.priority, 99),
                q.created_at,
            )
        )
        return questions

    @staticmethod
    def build_question_list_response(
        db: Session,
        project_id: UUID,
    ) -> QuestionListResponse:
        questions = ClarificationService.list_question_models(db=db, project_id=project_id)
        req_stmt = select(Requirement).where(Requirement.project_id == project_id)
        req_map = {r.requirement_id: r for r in db.scalars(req_stmt).all()}

        responses: list[QuestionResponse] = []
        open_count = 0
        answered_count = 0

        for q in questions:
            if q.status == "open":
                open_count += 1
            elif q.status == "answered":
                answered_count += 1
            linked = req_map.get(q.related_requirement_id) if q.related_requirement_id else None
            responses.append(
                QuestionResponse(
                    question_id=q.question_id,
                    project_id=q.project_id,
                    related_requirement_id=q.related_requirement_id,
                    related_requirement_item=linked.item if linked else None,
                    related_requirement_status=linked.status if linked else None,
                    question_text=q.question_text,
                    priority=q.priority,  # type: ignore[arg-type]
                    status=q.status,  # type: ignore[arg-type]
                    created_at=q.created_at,
                    answers=[AnswerResponse.model_validate(a) for a in q.answers],
                )
            )

        return QuestionListResponse(
            project_id=project_id,
            total=len(responses),
            open_count=open_count,
            answered_count=answered_count,
            questions=responses,
        )

    @staticmethod
    def get_question_for_user(
        db: Session,
        question_id: UUID,
        user_id: UUID,
    ) -> tuple[Question, Project] | None:
        stmt = (
            select(Question)
            .options(selectinload(Question.answers), selectinload(Question.project))
            .where(Question.question_id == question_id)
        )
        question = db.scalars(stmt).first()
        if question is None or question.project is None or question.project.user_id != user_id:
            return None
        return question, question.project

    @staticmethod
    def update_question(
        db: Session,
        question: Question,
        payload: QuestionUpdateRequest,
    ) -> Question:
        if payload.question_text is not None:
            question.question_text = payload.question_text
        if payload.priority is not None:
            question.priority = payload.priority
        if payload.status is not None:
            question.status = payload.status
        db.commit()
        db.refresh(question)
        return question

    @staticmethod
    def record_answer(
        db: Session,
        question: Question,
        project: Project,
        answer_text: str,
    ) -> Answer:
        # Append-only answer revision history (Section 9 & 12: retain answer history)
        answer = Answer(
            question_id=question.question_id,
            answer_text=answer_text.strip(),
        )
        db.add(answer)
        question.status = "answered"
        if project.status in ("draft", "analyzed"):
            project.status = "clarifying"
        db.commit()
        db.refresh(answer)
        return answer

    @staticmethod
    def revalidate_project_from_answers(
        db: Session,
        project: Project,
    ) -> tuple[list[UUID], int]:
        """
        Deterministically attaches recorded client answers as verified `client_answer`
        evidence onto their linked requirements and updates requirement status cleanly.
        Idempotent across repeated calls; never alters `project.original_request`.
        """
        questions = ClarificationService.list_question_models(db=db, project_id=project.project_id)
        req_stmt = (
            select(Requirement)
            .options(selectinload(Requirement.evidence_items))
            .where(Requirement.project_id == project.project_id)
        )
        req_map = {r.requirement_id: r for r in db.scalars(req_stmt).all()}

        updated_req_ids: list[UUID] = []
        newly_attached = 0

        for question in questions:
            if not question.answers:
                continue

            question.status = "answered"
            if not question.related_requirement_id:
                continue

            req = req_map.get(question.related_requirement_id)
            if req is None:
                continue

            # Latest answer revision represents the client's current decision,
            # while all prior revisions remain preserved in the `answers` table.
            latest_answer = question.answers[-1]
            existing_answer_texts = {
                ev.source_text.strip().lower()
                for ev in req.evidence_items
                if ev.source_type == "client_answer"
            }

            answer_changed = latest_answer.answer_text.strip().lower() not in existing_answer_texts
            if answer_changed:
                ref_label = f"Client answer to: {question.question_text[:90]}"
                new_evidence = Evidence(
                    requirement_id=req.requirement_id,
                    source_type="client_answer",
                    source_text=latest_answer.answer_text.strip(),
                    source_reference=ref_label,
                    is_verified=True,
                )
                db.add(new_evidence)
                req.evidence_items.append(new_evidence)
                newly_attached += 1

            status_updated = req.status != "confirmed"
            if status_updated or answer_changed:
                req.status = "confirmed"
                resolution_note = (
                    f"Clarified by client answer: \"{latest_answer.answer_text.strip()}\""
                )
                base_explanation = (req.explanation or "").split(" | Clarified by client answer:")[0].strip()
                req.explanation = (
                    f"{base_explanation} | {resolution_note}" if base_explanation else resolution_note
                )
                if req.requirement_id not in updated_req_ids:
                    updated_req_ids.append(req.requirement_id)

        # Update project lifecycle status transparently
        remaining_open = [q for q in questions if q.status == "open"]
        if questions and not remaining_open:
            project.status = "in_review"
        elif any(q.status == "answered" for q in questions):
            project.status = "clarifying"

        db.commit()
        return updated_req_ids, newly_attached
