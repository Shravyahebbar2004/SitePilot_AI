from __future__ import annotations

from datetime import datetime, timezone
from io import BytesIO
from uuid import UUID
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import BriefVersion, Project, Requirement
from app.schemas.brief import (
    BriefContent,
    BriefPendingItem,
    BriefResponse,
    BriefScopeItem,
    BriefUpdateRequest,
    BriefVersionSummary,
    DeliverableItem,
    ProjectBriefStateResponse,
)
from app.services.requirement_service import RequirementService

NAVY = colors.HexColor("#0F1E3A")
ROYAL_BLUE = colors.HexColor("#2563EB")
SLATE_TEXT = colors.HexColor("#1E293B")
MUTED_TEXT = colors.HexColor("#475569")
LIGHT_BG = colors.HexColor("#F8FAFC")
BORDER_COLOR = colors.HexColor("#CBD5E1")
EMERALD_BG = colors.HexColor("#ECFDF5")
EMERALD_TEXT = colors.HexColor("#065F46")
AMBER_BG = colors.HexColor("#FFFBEB")
AMBER_TEXT = colors.HexColor("#92400E")
ROSE_BG = colors.HexColor("#FFF1F2")
ROSE_TEXT = colors.HexColor("#9F1239")


def _safe(text: str | None) -> str:
    return escape((text or "").strip()).replace("\n", "<br/>")


def _summarize_evidence(req: Requirement) -> str:
    verified = [ev for ev in req.evidence_items if ev.is_verified]
    target = verified or req.evidence_items
    if not target:
        return "Confirmed via team review"
    parts: list[str] = []
    for ev in target[:2]:
        prefix = (
            "Client answer"
            if ev.source_type == "client_answer"
            else "Human review"
            if ev.source_type == "human_review"
            else "Original request"
        )
        parts.append(f'{prefix}: "{ev.source_text}"')
    return " | ".join(parts)


class BriefService:
    """Compile, version, edit, and export structured website project briefs."""

    @staticmethod
    def compile_brief_content(
        project: Project,
        requirements: list[Requirement],
    ) -> BriefContent:
        business_name = project.client.name if project.client else "Client Website"
        type_label = (
            project.project_type.replace("_", " / ").title()
            if project.project_type
            else "Website Project"
        )
        title = f"{business_name} — Website Project Brief"

        confirmed_reqs = [r for r in requirements if r.status == "confirmed"]
        pending_reqs = [r for r in requirements if r.status != "confirmed"]
        conflict_reqs = [r for r in requirements if r.status == "potential_conflict"]

        confirmed_scope = [
            BriefScopeItem(
                item=r.item,
                category=r.category,
                evidence_summary=_summarize_evidence(r),
            )
            for r in confirmed_reqs
        ]

        to_be_confirmed = [
            BriefPendingItem(
                item=r.item,
                status=r.status,
                priority=r.priority,
                reason=r.explanation or "Pending client clarification before estimation.",
            )
            for r in pending_reqs
        ]

        unresolved_conflicts = [
            f"{r.item}: {r.explanation or 'Conflicting statements require reconciliation.'}"
            for r in conflict_reqs
        ]

        # Build initial deliverables checklist grounded in confirmed items + core web baseline
        deliverables: list[DeliverableItem] = []
        seen_labels: set[str] = set()
        for r in confirmed_reqs:
            if r.category in ("functional", "design_content", "technical", "page", "feature", "content", "objective"):
                key = r.item.strip().lower()
                if key not in seen_labels:
                    seen_labels.add(key)
                    deliverables.append(
                        DeliverableItem(label=r.item, checked=False, source="confirmed")
                    )

        for baseline in (
            "Responsive desktop & mobile layout",
            "Discovery scope sign-off before development",
        ):
            if baseline.lower() not in seen_labels:
                deliverables.append(
                    DeliverableItem(label=baseline, checked=False, source="baseline")
                )

        if confirmed_scope:
            confirmed_preview = ", ".join(item.item for item in confirmed_scope[:4])
            overview = (
                f"{type_label} project for {business_name}. "
                f"Confirmed scope currently covers: {confirmed_preview}. "
                f"{len(to_be_confirmed)} item(s) remain marked To be confirmed prior to final estimation."
            )
        else:
            overview = (
                f"{type_label} project for {business_name}. "
                f"Initial discovery draft compiled from the client's preserved request; "
                f"{len(to_be_confirmed)} item(s) require clarification before scope approval."
            )

        return BriefContent(
            title=title,
            overview=overview,
            project_type=project.project_type,
            confirmed_scope=confirmed_scope,
            to_be_confirmed=to_be_confirmed,
            deliverables_checklist=deliverables,
            unresolved_conflicts=unresolved_conflicts,
            team_notes="",
        )

    @staticmethod
    def list_brief_versions(db: Session, project_id: UUID) -> list[BriefVersion]:
        stmt = (
            select(BriefVersion)
            .where(BriefVersion.project_id == project_id)
            .order_by(BriefVersion.version.desc())
        )
        return list(db.scalars(stmt).all())

    @staticmethod
    def generate_brief_version(db: Session, project: Project) -> BriefVersion:
        requirements = RequirementService.list_requirements(db=db, project_id=project.project_id)
        existing_versions = BriefService.list_brief_versions(db=db, project_id=project.project_id)
        next_version = (existing_versions[0].version + 1) if existing_versions else 1

        content = BriefService.compile_brief_content(project=project, requirements=requirements)

        brief = BriefVersion(
            project_id=project.project_id,
            version=next_version,
            content=content.model_dump(mode="json"),
            approval_status="draft",
            updated_at=datetime.now(timezone.utc),
        )
        db.add(brief)
        db.commit()
        db.refresh(brief)
        return brief

    @staticmethod
    def get_brief_state(db: Session, project_id: UUID) -> ProjectBriefStateResponse:
        versions = BriefService.list_brief_versions(db=db, project_id=project_id)
        latest = BriefResponse.model_validate(versions[0]) if versions else None
        summaries = [BriefVersionSummary.model_validate(v) for v in versions]
        return ProjectBriefStateResponse(
            project_id=project_id,
            latest_brief=latest,
            versions=summaries,
        )

    @staticmethod
    def update_latest_brief(
        db: Session,
        project: Project,
        payload: BriefUpdateRequest,
    ) -> BriefVersion | None:
        versions = BriefService.list_brief_versions(db=db, project_id=project.project_id)
        if not versions:
            return None

        latest = versions[0]
        if payload.content is not None:
            latest.content = payload.content.model_dump(mode="json")
        if payload.approval_status is not None:
            latest.approval_status = payload.approval_status
            if payload.approval_status == "approved":
                project.status = "approved"
            elif payload.approval_status == "in_review":
                project.status = "in_review"
            elif project.status == "approved":
                project.status = "in_review"

        latest.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(latest)
        return latest

    @staticmethod
    def render_brief_pdf(project: Project, brief: BriefVersion) -> bytes:
        content = BriefContent.model_validate(brief.content)
        buffer = BytesIO()

        doc = SimpleDocTemplate(
            buffer,
            pagesize=A4,
            leftMargin=18 * mm,
            rightMargin=18 * mm,
            topMargin=18 * mm,
            bottomMargin=18 * mm,
            title=content.title,
            author="Team Right Click | Right Click AI",
        )

        styles = getSampleStyleSheet()
        brand_style = ParagraphStyle(
            "BrandHeader",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=9,
            textColor=ROYAL_BLUE,
            spaceAfter=4,
        )
        title_style = ParagraphStyle(
            "BriefTitle",
            parent=styles["Heading1"],
            fontName="Helvetica-Bold",
            fontSize=18,
            leading=22,
            textColor=NAVY,
            spaceAfter=6,
        )
        meta_style = ParagraphStyle(
            "MetaStyle",
            parent=styles["Normal"],
            fontSize=9,
            textColor=MUTED_TEXT,
            spaceAfter=10,
        )
        section_style = ParagraphStyle(
            "SectionHeading",
            parent=styles["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=12,
            textColor=NAVY,
            spaceBefore=12,
            spaceAfter=6,
        )
        body_style = ParagraphStyle(
            "BodyStyle",
            parent=styles["Normal"],
            fontSize=9.5,
            leading=13.5,
            textColor=SLATE_TEXT,
        )
        small_style = ParagraphStyle(
            "SmallStyle",
            parent=styles["Normal"],
            fontSize=8.5,
            leading=11.5,
            textColor=MUTED_TEXT,
        )

        story = []

        # Brand Header & Title
        story.append(Paragraph("TEAM RIGHT CLICK  |  RIGHT CLICK AI", brand_style))
        story.append(Paragraph(_safe(content.title), title_style))

        approval_text = {
            "draft": "DRAFT — AI-ASSISTED OUTPUT REQUIRING HUMAN REVIEW BEFORE ESTIMATION",
            "in_review": "IN REVIEW — UNDER RIGHT CLICK TEAM REVIEW",
            "approved": "APPROVED — REVIEWED BY RIGHT CLICK FOR ESTIMATION & DEVELOPMENT",
        }.get(brief.approval_status, brief.approval_status.upper())

        approval_bg = (
            EMERALD_BG
            if brief.approval_status == "approved"
            else AMBER_BG
            if brief.approval_status == "in_review"
            else ROSE_BG
        )
        approval_fg = (
            EMERALD_TEXT
            if brief.approval_status == "approved"
            else AMBER_TEXT
            if brief.approval_status == "in_review"
            else ROSE_TEXT
        )

        updated_str = brief.updated_at.strftime("%Y-%m-%d %H:%M UTC")
        story.append(
            Paragraph(
                f"Brief Version: v{brief.version}  •  Updated: {updated_str}  •  "
                f"Project ID: {project.project_id}",
                meta_style,
            )
        )

        status_banner = Table(
            [[Paragraph(f"<b>Review Status:</b> {_safe(approval_text)}", ParagraphStyle("StatusBanner", parent=body_style, fontSize=8.5, textColor=approval_fg))]],
            colWidths=[174 * mm],
        )
        status_banner.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), approval_bg),
                    ("BOX", (0, 0), (-1, -1), 0.6, approval_fg),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        story.append(status_banner)
        story.append(Spacer(1, 8))
        story.append(HRFlowable(width="100%", thickness=0.7, color=BORDER_COLOR))

        # 1. Project Overview
        story.append(Paragraph("1. Project Overview", section_style))
        story.append(Paragraph(_safe(content.overview), body_style))

        # 2. Confirmed Scope
        story.append(Paragraph("2. Confirmed Scope (Evidence-Backed)", section_style))
        if content.confirmed_scope:
            rows = [
                [
                    Paragraph("<b>Requirement</b>", small_style),
                    Paragraph("<b>Category</b>", small_style),
                    Paragraph("<b>Supporting Evidence</b>", small_style),
                ]
            ]
            for item in content.confirmed_scope:
                rows.append(
                    [
                        Paragraph(_safe(item.item), body_style),
                        Paragraph(_safe(item.category), small_style),
                        Paragraph(_safe(item.evidence_summary), small_style),
                    ]
                )
            confirmed_table = Table(rows, colWidths=[58 * mm, 26 * mm, 90 * mm], repeatRows=1)
            confirmed_table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), EMERALD_BG),
                        ("GRID", (0, 0), (-1, -1), 0.4, BORDER_COLOR),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("LEFTPADDING", (0, 0), (-1, -1), 6),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                        ("TOPPADDING", (0, 0), (-1, -1), 5),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            story.append(confirmed_table)
        else:
            story.append(
                Paragraph("No requirements have been confirmed yet.", small_style)
            )

        # 3. To Be Confirmed / Unresolved Decisions
        story.append(Paragraph("3. To Be Confirmed (Open Decisions & Risks)", section_style))
        if content.to_be_confirmed:
            rows = [
                [
                    Paragraph("<b>Pending Item</b>", small_style),
                    Paragraph("<b>Status / Priority</b>", small_style),
                    Paragraph("<b>Notes / Clarification Needed</b>", small_style),
                ]
            ]
            for pending in content.to_be_confirmed:
                status_str = f"{pending.status.replace('_', ' ').title()} ({pending.priority.upper()})"
                rows.append(
                    [
                        Paragraph(_safe(pending.item), body_style),
                        Paragraph(_safe(status_str), small_style),
                        Paragraph(_safe(pending.reason), small_style),
                    ]
                )
            pending_table = Table(rows, colWidths=[56 * mm, 34 * mm, 84 * mm], repeatRows=1)
            pending_table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), AMBER_BG),
                        ("GRID", (0, 0), (-1, -1), 0.4, BORDER_COLOR),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("LEFTPADDING", (0, 0), (-1, -1), 6),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                        ("TOPPADDING", (0, 0), (-1, -1), 5),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            story.append(pending_table)
        else:
            story.append(
                Paragraph("All identified decisions have been resolved.", small_style)
            )

        # 4. Deliverables Checklist
        story.append(Paragraph("4. Deliverables Checklist", section_style))
        if content.deliverables_checklist:
            for item in content.deliverables_checklist:
                box = "[x]" if item.checked else "[ ]"
                story.append(Paragraph(f"{box}  {_safe(item.label)}", body_style))
                story.append(Spacer(1, 2))
        else:
            story.append(Paragraph("No deliverables listed yet.", small_style))

        # 5. Right Click Team Notes (if present)
        if content.team_notes.strip():
            story.append(Paragraph("5. Right Click Team & Estimation Notes", section_style))
            story.append(Paragraph(_safe(content.team_notes), body_style))

        # 6. Preserved Original Client Request (Source Record)
        story.append(Paragraph("Source Record — Preserved Original Client Request", section_style))
        source_box = Table(
            [[Paragraph(_safe(project.original_request), small_style)]],
            colWidths=[174 * mm],
        )
        source_box.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), LIGHT_BG),
                    ("BOX", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        story.append(source_box)

        story.append(Spacer(1, 10))
        story.append(
            Paragraph(
                "Generated by Right Click AI for Team Right Click. AI-assisted output is a discovery "
                "draft, not a contract; human review and explicit approval are required prior to development.",
                ParagraphStyle("Footer", parent=small_style, fontSize=7.5, textColor=MUTED_TEXT),
            )
        )

        doc.build(story)
        return buffer.getvalue()

    @staticmethod
    def render_brief_markdown(project: Project, brief: BriefVersion) -> str:
        content = BriefContent.model_validate(brief.content)
        updated_str = brief.updated_at.strftime("%Y-%m-%d %H:%M UTC")
        lines = [
            f"# {content.title}",
            "",
            f"- **Platform:** Right Click AI (Team Right Click)",
            f"- **Brief Version:** v{brief.version}",
            f"- **Review Status:** `{brief.approval_status.upper()}`",
            f"- **Updated:** {updated_str}",
            f"- **Project ID:** `{project.project_id}`",
            "",
            "## 1. Project Overview",
            content.overview,
            "",
            "## 2. Confirmed Scope (Evidence-Backed)",
        ]
        if content.confirmed_scope:
            for item in content.confirmed_scope:
                lines.append(f"- **{item.item}** (`{item.category}`) — {item.evidence_summary}")
        else:
            lines.append("- _No requirements confirmed yet._")

        lines.extend(["", "## 3. To Be Confirmed (Open Decisions & Risks)"])
        if content.to_be_confirmed:
            for pending in content.to_be_confirmed:
                lines.append(
                    f"- **{pending.item}** (`{pending.status}` | `{pending.priority.upper()}`): "
                    f"{pending.reason}"
                )
        else:
            lines.append("- _All identified scoping decisions are resolved._")

        if content.unresolved_conflicts:
            lines.extend(["", "## Unresolved Potential Conflicts"])
            for conflict in content.unresolved_conflicts:
                lines.append(f"- {conflict}")

        lines.extend(["", "## 4. Deliverables Checklist"])
        if content.deliverables_checklist:
            for item in content.deliverables_checklist:
                box = "x" if item.checked else " "
                lines.append(f"- [{box}] {item.label}")
        else:
            lines.append("- _No deliverables listed._")

        if content.team_notes.strip():
            lines.extend(["", "## 5. Right Click Team & Estimation Notes", content.team_notes.strip()])

        lines.extend(
            [
                "",
                "## Source Record — Preserved Original Client Request",
                f"> {project.original_request.replace(chr(10), chr(10) + '> ')}",
                "",
                "---",
                "_Generated by Right Click AI. AI-assisted output is a discovery draft, not a contract; "
                "human review and explicit approval are required before development._",
                "",
            ]
        )
        return "\n".join(lines)
