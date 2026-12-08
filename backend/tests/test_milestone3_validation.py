import asyncio
from datetime import datetime, timezone
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.main import create_app
from app.schemas.analysis import (
    AIExtractionResult,
    AnalysisMetadata,
    ExtractedRequirementCandidate,
)
from app.schemas.project import AuthenticatedUser
from app.services.access_service import get_current_user
from app.services.ai_service import AIServiceAdapter, get_ai_adapter
from app.services.validation_service import ValidationService


class StubAIAdapter(AIServiceAdapter):
    def __init__(self, result: AIExtractionResult) -> None:
        super().__init__(api_key="test-key", model="gemini-3-flash-preview")
        self.result = result

    async def extract_requirements(
        self,
        original_request: str,
        business_name: str | None = None,
        business_type: str | None = None,
    ) -> tuple[AIExtractionResult, AnalysisMetadata]:
        return (
            self.result,
            AnalysisMetadata(
                provider="gemini",
                model=self.model,
                prompt_version="v1.0.0",
                analyzed_at=datetime.now(timezone.utc),
            ),
        )


@pytest.fixture()
def test_app():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    app = create_app()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    yield app

    Base.metadata.drop_all(bind=engine)


def run_request(app, method: str, url: str, **kwargs) -> httpx.Response:
    async def _call():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.request(method, url, **kwargs)

    return asyncio.run(_call())


def test_assumption_guard_flags_hallucinated_and_missing_evidence():
    original_request = "I own a clothing store and want a website to display my products."
    extraction = AIExtractionResult(
        project_type="catalogue_ecommerce",
        project_type_label="Clothing store website",
        stated_objective="Display clothing products online.",
        requirements=[
            # Valid quote (different capitalization should still verify)
            ExtractedRequirementCandidate(
                item="Product display",
                category="feature",
                status="confirmed",
                explanation="Client explicitly asked to display products.",
                priority="medium",
                evidence_quote="Display my products",
            ),
            # Hallucinated quote absent from original_request
            ExtractedRequirementCandidate(
                item="Online Stripe checkout",
                category="feature",
                status="confirmed",
                explanation="Client wants online checkout.",
                priority="high",
                evidence_quote="accept credit cards online",
            ),
            # Confirmed item with NO evidence quote at all
            ExtractedRequirementCandidate(
                item="24/7 Live Chat",
                category="feature",
                status="confirmed",
                explanation="Useful for store visitors.",
                priority="low",
                evidence_quote=None,
            ),
        ],
    )

    result = ValidationService.validate_and_enrich(
        extraction=extraction,
        original_request=original_request,
    )

    by_item = {r.item: r for r in result.requirements}

    # Valid confirmed item stays confirmed and verified
    assert by_item["Product display"].status == "confirmed"
    assert by_item["Product display"].evidence_items[0].is_verified is True

    # Hallucinated quote is NEVER accepted as confirmed
    assert by_item["Online Stripe checkout"].status == "flagged_review"
    assert by_item["Online Stripe checkout"].priority == "high"
    assert by_item["Online Stripe checkout"].evidence_items[0].is_verified is False

    # Missing quote is NEVER accepted as confirmed
    assert by_item["24/7 Live Chat"].status == "flagged_review"
    assert by_item["24/7 Live Chat"].priority == "high"

    # Both warnings returned separately
    warning_codes = {w.code for w in result.warnings}
    assert "UNVERIFIED_EVIDENCE" in warning_codes
    assert "MISSING_EVIDENCE" in warning_codes

    # Context-aware gap detection added missing catalogue/ecommerce decisions
    missing_titles = [r.item for r in result.requirements if r.status == "missing"]
    assert any("Payment method" in t for t in missing_titles)
    assert any("Delivery" in t for t in missing_titles)


def test_context_gap_detection_avoids_over_questioning_well_specified_request():
    original_request = (
        "I need a business portfolio website with Home, About, Services, and Contact pages. "
        "Customers will reach us via an email form and WhatsApp. "
        "We will supply all photos, logo, and text copy. Launch deadline is 2 weeks."
    )
    extraction = AIExtractionResult(
        project_type="business_portfolio",
        project_type_label="Business portfolio website",
        stated_objective="Publish business portfolio and collect enquiries.",
        requirements=[
            ExtractedRequirementCandidate(
                item="Pages: Home, About, Services, Contact",
                category="page",
                status="confirmed",
                explanation="Client listed all four pages.",
                priority="medium",
                evidence_quote="Home, About, Services, and Contact pages",
            ),
        ],
    )

    result = ValidationService.validate_and_enrich(
        extraction=extraction,
        original_request=original_request,
    )
    # Because pages, contact method, content/photos, and deadline are already stated,
    # none of those 4 checklist gaps should be falsely added as missing.
    assert [r for r in result.requirements if r.status == "missing"] == []


def test_potential_conflict_verifies_both_quotes_and_human_review_patch_works(test_app):
    user = AuthenticatedUser(user_id=uuid4(), email="shravya@rightclick.example")
    test_app.dependency_overrides[get_current_user] = lambda: user

    stub = AIExtractionResult(
        project_type="business_portfolio",
        project_type_label="Portfolio website",
        stated_objective="Share portfolio online.",
        requirements=[
            ExtractedRequirementCandidate(
                item="Public vs members-only visibility",
                category="constraint",
                status="potential_conflict",
                explanation="Client requested both restricted member viewing and all public pages.",
                priority="medium",
                evidence_quote="Only members can view",
                conflicting_quote="all pages must be public",
            ),
            ExtractedRequirementCandidate(
                item="Unverified mobile app",
                category="feature",
                status="confirmed",
                explanation="Model hallucinated an iOS app.",
                priority="low",
                evidence_quote="build an iOS app too",
            ),
        ],
    )
    test_app.dependency_overrides[get_ai_adapter] = lambda: StubAIAdapter(stub)

    original = "Only members can view the portfolio; all pages must be public."
    create_resp = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        json={"business_name": "Members Studio", "original_request": original},
    )
    project_id = create_resp.json()["project_id"]

    analyze_resp = run_request(test_app, "POST", f"/api/v1/projects/{project_id}/analyze")
    assert analyze_resp.status_code == 200
    body = analyze_resp.json()

    conflict_req = next(r for r in body["requirements"] if r["status"] == "potential_conflict")
    assert conflict_req["priority"] == "high"
    assert len(conflict_req["evidence_items"]) == 2
    assert all(ev["is_verified"] is True for ev in conflict_req["evidence_items"])

    flagged_req = next(r for r in body["requirements"] if r["item"] == "Unverified mobile app")
    assert flagged_req["status"] == "flagged_review"
    assert len(body["validation_warnings"]) == 1
    assert body["validation_warnings"][0]["requirement_id"] == flagged_req["requirement_id"]

    # Human reviewer corrects the flagged item and adds a review note
    patch_resp = run_request(
        test_app,
        "PATCH",
        f"/api/v1/projects/{project_id}/requirements/{flagged_req['requirement_id']}",
        json={
            "status": "missing",
            "explanation": "Confirmed not requested; removed from confirmed scope.",
            "review_note": "Checked original message — no mobile app mentioned.",
        },
    )
    assert patch_resp.status_code == 200
    patched = patch_resp.json()
    assert patched["status"] == "missing"
    assert any(ev["source_type"] == "human_review" for ev in patched["evidence_items"])

    # Original request remains completely immutable
    proj_resp = run_request(test_app, "GET", f"/api/v1/projects/{project_id}")
    assert proj_resp.json()["original_request"] == original
