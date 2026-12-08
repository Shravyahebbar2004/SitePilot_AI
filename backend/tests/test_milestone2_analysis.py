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
from app.services.ai_service import AIProviderError, AIServiceAdapter, get_ai_adapter


class FakeSuccessAIAdapter(AIServiceAdapter):
    def __init__(self, result: AIExtractionResult) -> None:
        super().__init__(api_key="test-key", model="gemini-2.5-flash")
        self.result = result

    async def extract_requirements(
        self,
        original_request: str,
        business_name: str | None = None,
        business_type: str | None = None,
    ) -> tuple[AIExtractionResult, AnalysisMetadata]:
        metadata = AnalysisMetadata(
            provider="gemini",
            model=self.model,
            prompt_version="v1.0.0",
            analyzed_at=datetime.now(timezone.utc),
        )
        return self.result, metadata


class FakeFailingAIAdapter(AIServiceAdapter):
    def __init__(self, status_code: int = 503) -> None:
        super().__init__(api_key="test-key", model="gemini-2.5-flash")
        self.status_code = status_code

    async def extract_requirements(
        self,
        original_request: str,
        business_name: str | None = None,
        business_type: str | None = None,
    ):
        raise AIProviderError("AI provider temporarily unavailable.", status_code=self.status_code)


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


def test_analyze_extracts_four_way_classification_and_evidence(test_app):
    user_a = AuthenticatedUser(user_id=uuid4(), email="anirudha@rightclick.example")
    user_b = AuthenticatedUser(user_id=uuid4(), email="other@rightclick.example")
    test_app.dependency_overrides[get_current_user] = lambda: user_a

    fake_result = AIExtractionResult(
        project_type="catalogue_ecommerce",
        project_type_label="Clothing store website",
        stated_objective="Display clothing products online.",
        requirements=[
            ExtractedRequirementCandidate(
                item="Product display",
                category="feature",
                status="confirmed",
                explanation="Client explicitly requested displaying products.",
                priority="high",
                evidence_quote="display my products",
            ),
            ExtractedRequirementCandidate(
                item="Online purchasing vs catalogue only",
                category="decision",
                status="ambiguous",
                explanation="Displaying products does not establish whether checkout is required.",
                priority="high",
                evidence_quote="display my products",
            ),
            ExtractedRequirementCandidate(
                item="Payment method",
                category="decision",
                status="missing",
                explanation="No payment arrangement was specified in the request.",
                priority="high",
                evidence_quote=None,
            ),
            ExtractedRequirementCandidate(
                item="Public vs members-only visibility",
                category="constraint",
                status="potential_conflict",
                explanation="Both restricted member access and fully public pages were mentioned.",
                priority="high",
                evidence_quote="Only members can view",
                conflicting_quote="all pages must be public",
            ),
        ],
    )
    test_app.dependency_overrides[get_ai_adapter] = lambda: FakeSuccessAIAdapter(fake_result)

    original = (
        "I own a clothing store and want a website to display my products. "
        "Only members can view, and all pages must be public."
    )
    create_resp = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        json={"business_name": "Loom Apparel", "original_request": original},
    )
    assert create_resp.status_code == 201
    project_id = create_resp.json()["project_id"]

    analyze_resp = run_request(test_app, "POST", f"/api/v1/projects/{project_id}/analyze")
    assert analyze_resp.status_code == 200
    body = analyze_resp.json()
    assert body["status"] == "analyzed"
    assert body["project_type"] == "catalogue_ecommerce"
    assert body["metadata"]["provider"] == "gemini"
    assert body["metadata"]["prompt_version"] == "v1.0.0"
    assert body["counts"]["confirmed"] == 1
    assert body["counts"]["ambiguous"] == 1
    assert body["counts"]["missing"] >= 1
    assert body["counts"]["potential_conflict"] == 1
    assert body["counts"]["flagged_review"] == 0

    initial_total = len(body["requirements"])
    conflict_item = next(r for r in body["requirements"] if r["status"] == "potential_conflict")
    assert len(conflict_item["evidence_items"]) == 2

    # Retrieve persisted requirements via GET endpoint
    get_req_resp = run_request(test_app, "GET", f"/api/v1/projects/{project_id}/requirements")
    assert get_req_resp.status_code == 200
    assert len(get_req_resp.json()["requirements"]) == initial_total

    # Repeated analysis replaces candidates cleanly without duplicating rows
    reanalyze_resp = run_request(test_app, "POST", f"/api/v1/projects/{project_id}/analyze")
    assert reanalyze_resp.status_code == 200
    assert len(reanalyze_resp.json()["requirements"]) == initial_total

    # Cross-project access control enforced on analyze & requirements endpoints
    test_app.dependency_overrides[get_current_user] = lambda: user_b
    assert run_request(test_app, "POST", f"/api/v1/projects/{project_id}/analyze").status_code == 404
    assert run_request(test_app, "GET", f"/api/v1/projects/{project_id}/requirements").status_code == 404


def test_ai_provider_failure_preserves_project_and_does_not_fabricate(test_app):
    user_a = AuthenticatedUser(user_id=uuid4(), email="shravya@rightclick.example")
    test_app.dependency_overrides[get_current_user] = lambda: user_a
    test_app.dependency_overrides[get_ai_adapter] = lambda: FakeFailingAIAdapter(status_code=503)

    create_resp = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        json={"original_request": "I need a modern website for my bakery."},
    )
    project_id = create_resp.json()["project_id"]

    analyze_resp = run_request(test_app, "POST", f"/api/v1/projects/{project_id}/analyze")
    assert analyze_resp.status_code == 503

    # Original project remains intact in draft status with zero fabricated requirements
    project_resp = run_request(test_app, "GET", f"/api/v1/projects/{project_id}")
    assert project_resp.status_code == 200
    assert project_resp.json()["status"] == "draft"

    req_resp = run_request(test_app, "GET", f"/api/v1/projects/{project_id}/requirements")
    assert req_resp.status_code == 200
    assert req_resp.json()["requirements"] == []


def test_ai_json_parser_handles_fences_and_rejects_malformed():
    valid_fenced = """```json
    {
      "project_type": "restaurant",
      "project_type_label": "Restaurant website",
      "stated_objective": "Show menu and accept table bookings.",
      "requirements": []
    }
    ```"""
    parsed = AIServiceAdapter._parse_and_validate_json(valid_fenced)
    assert parsed.project_type == "restaurant"

    with pytest.raises(AIProviderError) as exc_info:
        AIServiceAdapter._parse_and_validate_json("not valid json {")
    assert exc_info.value.status_code == 502
