from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.schemas.analysis import (
    AIExtractionResult,
    ExtractedRequirementCandidate,
    PriorityLevel,
    RequirementStatus,
    ValidationWarning,
)
from app.services.gap_analysis_service import GapAnalysisService

HIGH_IMPACT_KEYWORDS = (
    "payment",
    "checkout",
    "online purchasing",
    "buy online",
    "booking",
    "reservation",
    "appointment",
    "order",
    "deadline",
    "timeline",
    "launch",
    "budget",
    "member",
    "login",
    "access",
    "public",
    "conflict",
)

MEDIUM_IMPACT_CATEGORIES = {
    "functional",
    "technical",
    "design_content",
    "business_timeline",
    "feature",
    "page",
    "decision",
    "responsibility",
    "content",
}


@dataclass
class ValidatedEvidence:
    source_type: str
    source_text: str
    source_reference: str
    is_verified: bool


@dataclass
class ValidatedRequirement:
    item: str
    category: str
    status: RequirementStatus
    explanation: str
    priority: PriorityLevel
    evidence_items: list[ValidatedEvidence] = field(default_factory=list)


@dataclass
class ValidationPipelineResult:
    project_type: str
    project_type_label: str
    stated_objective: str
    requirements: list[ValidatedRequirement]
    warnings: list[ValidationWarning]


def normalize_quote_text(text: str) -> str:
    """Normalize typography and whitespace for deterministic substring matching."""
    cleaned = (
        text.replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u2018", "'")
        .replace("\u2019", "'")
        .replace("\u2013", "-")
        .replace("\u2014", "-")
    )
    cleaned = re.sub(r"\s+", " ", cleaned).strip().lower()
    # Strip outer quotation marks if the model wrapped a verbatim quote in quotes
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ('"', "'"):
        cleaned = cleaned[1:-1].strip()
    return cleaned


def verify_quote_in_sources(
    quote: str | None,
    original_request: str,
    client_answers: list[tuple[str, str]] | None = None,
) -> tuple[bool, str, str]:
    """
    Checks whether `quote` appears verbatim (case/whitespace-normalized) in either
    the original request or a recorded client answer.
    Returns (is_verified, source_type, source_reference).
    """
    if not quote or not quote.strip():
        return False, "original_request", "Missing source quote"

    normalized_quote = normalize_quote_text(quote)
    if len(normalized_quote) < 2:
        return False, "original_request", "Quote too short to verify"

    normalized_request = normalize_quote_text(original_request)
    if normalized_quote in normalized_request:
        return True, "original_request", "Original client request"

    if client_answers:
        for answer_ref, answer_text in client_answers:
            if normalized_quote in normalize_quote_text(answer_text):
                return True, "client_answer", answer_ref

    return False, "original_request", "Unverified — phrase not found in source text"


def compute_transparent_priority(
    item: str,
    category: str,
    status: RequirementStatus,
    explanation: str,
) -> PriorityLevel:
    """
    Transparent, deterministic priority rules (Section 8.3):
    - HIGH: conflicts, Assumption Guard flags, core objective/dates/constraints,
      or scope/cost/transactional impact keywords.
    - MEDIUM: ambiguous items or functional/page/decision/content/responsibility items.
    - LOW: secondary informational items.
    """
    if status in ("potential_conflict", "flagged_review"):
        return "high"

    combined = f"{item} {explanation}".lower()
    if category in ("date", "constraint", "objective"):
        return "high"
    if any(kw in combined for kw in HIGH_IMPACT_KEYWORDS):
        return "high"

    if status == "ambiguous" or category in MEDIUM_IMPACT_CATEGORIES:
        return "medium"

    return "low"


class ValidationService:
    """
    Deterministic validation & Assumption Guard layer (Section 7.4 & 8.1).
    Stops unsupported AI output from ever being displayed as Confirmed scope.
    """

    @staticmethod
    def validate_and_enrich(
        extraction: AIExtractionResult,
        original_request: str,
        explicit_project_type: str | None = None,
        client_answers: list[tuple[str, str]] | None = None,
    ) -> ValidationPipelineResult:
        effective_project_type = (
            explicit_project_type
            if explicit_project_type and explicit_project_type != "other"
            else extraction.project_type
        )

        validated_items: list[ValidatedRequirement] = []
        warnings: list[ValidationWarning] = []
        seen_keys: set[str] = set()
        accepted_for_gap_check: list[ExtractedRequirementCandidate] = []

        # Pass 1: Run Assumption Guard deterministically on AI candidates FIRST
        # so hallucinated/flagged items can never mask real missing context gaps.
        for candidate in extraction.requirements:
            clean_item = candidate.item.strip()
            dedup_key = re.sub(r"[^a-z0-9]+", " ", clean_item.lower()).strip()
            if not dedup_key or dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)

            status: RequirementStatus = candidate.status
            explanation = candidate.explanation.strip()
            evidence_records: list[ValidatedEvidence] = []

            if status in ("confirmed", "ambiguous"):
                raw_quote = (candidate.evidence_quote or "").strip()
                if not raw_quote:
                    original_label = status
                    status = "flagged_review"
                    explanation = (
                        f"{explanation} "
                        f"[Assumption Guard: AI marked this '{original_label}' without citing a "
                        f"source phrase; downgraded for human review.]"
                    )
                    warnings.append(
                        ValidationWarning(
                            item=clean_item,
                            code="MISSING_EVIDENCE",
                            message=(
                                f"'{clean_item}' was labelled '{original_label}' with no source "
                                f"quotation and has been flagged for human review."
                            ),
                        )
                    )
                else:
                    verified, src_type, src_ref = verify_quote_in_sources(
                        quote=raw_quote,
                        original_request=original_request,
                        client_answers=client_answers,
                    )
                    evidence_records.append(
                        ValidatedEvidence(
                            source_type=src_type,
                            source_text=raw_quote,
                            source_reference=src_ref,
                            is_verified=verified,
                        )
                    )
                    if not verified:
                        original_label = status
                        status = "flagged_review"
                        explanation = (
                            f"{explanation} "
                            f"[Assumption Guard: Quoted phrase was not found in the client's "
                            f"source text; cannot be accepted as '{original_label}'.]"
                        )
                        warnings.append(
                            ValidationWarning(
                                item=clean_item,
                                code="UNVERIFIED_EVIDENCE",
                                message=(
                                    f"'{clean_item}' cited \"{raw_quote}\", which was not found "
                                    f"in the source request. Flagged for human review."
                                ),
                            )
                        )

            elif status == "potential_conflict":
                quotes = [
                    (
                        (candidate.evidence_quote or "").strip(),
                        "Original client request (statement 1)",
                    ),
                    (
                        (candidate.conflicting_quote or "").strip(),
                        "Original client request (statement 2)",
                    ),
                ]
                verified_count = 0
                for raw_q, fallback_ref in quotes:
                    if not raw_q:
                        continue
                    verified, src_type, src_ref = verify_quote_in_sources(
                        quote=raw_q,
                        original_request=original_request,
                        client_answers=client_answers,
                    )
                    if verified:
                        verified_count += 1
                    evidence_records.append(
                        ValidatedEvidence(
                            source_type=src_type,
                            source_text=raw_q,
                            source_reference=fallback_ref if verified else src_ref,
                            is_verified=verified,
                        )
                    )

                if verified_count < 2:
                    warnings.append(
                        ValidationWarning(
                            item=clean_item,
                            code="INCOMPLETE_CONFLICT_EVIDENCE",
                            message=(
                                f"Potential conflict '{clean_item}' requires two verified source "
                                f"statements (found {verified_count}). Please reconcile manually."
                            ),
                        )
                    )

            elif status == "missing":
                evidence_records = []

            if status != "flagged_review":
                accepted_for_gap_check.append(candidate)

            priority = compute_transparent_priority(
                item=clean_item,
                category=candidate.category,
                status=status,
                explanation=explanation,
            )

            validated_items.append(
                ValidatedRequirement(
                    item=clean_item,
                    category=candidate.category,
                    status=status,
                    explanation=explanation,
                    priority=priority,
                    evidence_items=evidence_records,
                )
            )

        # Pass 2: Apply context-aware gap detection against ONLY accepted requirements
        answers_blob = " ".join(text for _, text in (client_answers or []))
        context_gaps = GapAnalysisService.find_missing_gaps(
            project_type=effective_project_type,
            original_request=original_request,
            existing_candidates=accepted_for_gap_check,
            client_answers_text=answers_blob,
        )
        for gap in context_gaps:
            clean_item = gap.item.strip()
            dedup_key = re.sub(r"[^a-z0-9]+", " ", clean_item.lower()).strip()
            if not dedup_key or dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)
            validated_items.append(
                ValidatedRequirement(
                    item=clean_item,
                    category=gap.category,
                    status="missing",
                    explanation=gap.explanation.strip(),
                    priority=compute_transparent_priority(
                        item=clean_item,
                        category=gap.category,
                        status="missing",
                        explanation=gap.explanation,
                    ),
                    evidence_items=[],
                )
            )

        return ValidationPipelineResult(
            project_type=effective_project_type,
            project_type_label=extraction.project_type_label,
            stated_objective=extraction.stated_objective,
            requirements=validated_items,
            warnings=warnings,
        )
