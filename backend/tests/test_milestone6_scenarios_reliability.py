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


class StubAIAdapter(AIServiceAdapter):
    def __init__(self, result: AIExtractionResult | None = None, error: AIProviderError | None = None):
        super().__init__(api_key="test-key", model="gemini-3-flash-preview")
        self.result = result
        self.error = error

    async def extract_requirements(
        self,
        original_request: str,
        business_name: str | None = None,
        business_type: str | None = None,
    ) -> tuple[AIExtractionResult, AnalysisMetadata]:
        if self.error is not None:
            raise self.error
        assert self.result is not None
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


def test_root_endpoint_and_reliability_input_validation(test_app):
    # Root Vercel probe returns 200
    root_resp = run_request(test_app, "GET", "/")
    assert root_resp.status_code == 200
    assert root_resp.json()["status"] == "ok"

    user = AuthenticatedUser(user_id=uuid4(), email="anirudha@rightclick.example")
    test_app.dependency_overrides[get_current_user] = lambda: user

    # Empty input rejected
    assert run_request(test_app, "POST", "/api/v1/projects", json={"original_request": ""}).status_code == 422

    # Over-length input (> 15,000 chars) rejected cleanly
    too_long = "a" * 15001
    assert (
        run_request(test_app, "POST", "/api/v1/projects", json={"original_request": too_long}).status_code
        == 422
    )

    # Malformed raw JSON rejected cleanly
    malformed = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        content="{not valid json",
        headers={"Content-Type": "application/json"},
    )
    assert malformed.status_code == 422


def test_scenario_vague_bakery_and_restaurant_contexts(test_app):
    user = AuthenticatedUser(user_id=uuid4(), email="shravya@rightclick.example")
    test_app.dependency_overrides[get_current_user] = lambda: user

    # Scenario 1: Vague bakery request -> flags "modern" as ambiguous & generates relevant questions
    bakery_stub = AIExtractionResult(
        project_type="business_portfolio",
        project_type_label="Bakery website",
        stated_objective="Create a website for a bakery.",
        requirements=[
            ExtractedRequirementCandidate(
                item="Bakery website",
                category="objective",
                status="confirmed",
                explanation="Client stated they need a website for their bakery.",
                priority="high",
                evidence_quote="website for my bakery",
            ),
            ExtractedRequirementCandidate(
                item="Modern visual style",
                category="constraint",
                status="ambiguous",
                explanation="'Modern' is subjective and requires visual examples.",
                priority="medium",
                evidence_quote="modern",
            ),
        ],
    )
    test_app.dependency_overrides[get_ai_adapter] = lambda: StubAIAdapter(result=bakery_stub)

    p1 = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        json={"original_request": "I need a modern website for my bakery."},
    ).json()["project_id"]

    res1 = run_request(test_app, "POST", f"/api/v1/projects/{p1}/analyze").json()
    assert any(r["status"] == "ambiguous" and "modern" in r["item"].lower() for r in res1["requirements"])
    q1 = run_request(test_app, "GET", f"/api/v1/projects/{p1}/questions").json()
    assert q1["open_count"] >= 2

    # Scenario 4: Restaurant request -> extracts menu & table booking and clarifies booking details
    restaurant_stub = AIExtractionResult(
        project_type="restaurant",
        project_type_label="Restaurant website",
        stated_objective="Show menu and allow table bookings.",
        requirements=[
            ExtractedRequirementCandidate(
                item="Display restaurant menu",
                category="content",
                status="confirmed",
                explanation="Client asked to show the menu.",
                priority="medium",
                evidence_quote="Show menu",
            ),
            ExtractedRequirementCandidate(
                item="Table booking",
                category="feature",
                status="ambiguous",
                explanation="Booking rules (slots, party size, confirmation) are unspecified.",
                priority="high",
                evidence_quote="let people book tables",
            ),
        ],
    )
    test_app.dependency_overrides[get_ai_adapter] = lambda: StubAIAdapter(result=restaurant_stub)

    p2 = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        json={"original_request": "Show menu and let people book tables."},
    ).json()["project_id"]

    res2 = run_request(test_app, "POST", f"/api/v1/projects/{p2}/analyze").json()
    assert res2["project_type"] == "restaurant"
    q2 = run_request(test_app, "GET", f"/api/v1/projects/{p2}/questions").json()
    assert any("book" in q["question_text"].lower() for q in q2["questions"])


def test_reliability_timeout_rate_limit_and_project_deletion(test_app):
    user_a = AuthenticatedUser(user_id=uuid4(), email="anirudha@rightclick.example")
    user_b = AuthenticatedUser(user_id=uuid4(), email="other@rightclick.example")
    test_app.dependency_overrides[get_current_user] = lambda: user_a

    p_id = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        json={"business_name": "E-Shop", "original_request": "Customers should buy products online."},
    ).json()["project_id"]

    # AI timeout (504)
    test_app.dependency_overrides[get_ai_adapter] = lambda: StubAIAdapter(
        error=AIProviderError("Timed out", status_code=504)
    )
    assert run_request(test_app, "POST", f"/api/v1/projects/{p_id}/analyze").status_code == 504

    # AI rate limit (429)
    test_app.dependency_overrides[get_ai_adapter] = lambda: StubAIAdapter(
        error=AIProviderError("Rate limited", status_code=429)
    )
    assert run_request(test_app, "POST", f"/api/v1/projects/{p_id}/analyze").status_code == 429

    # User B cannot delete User A's project
    test_app.dependency_overrides[get_current_user] = lambda: user_b
    assert run_request(test_app, "DELETE", f"/api/v1/projects/{p_id}").status_code == 404

    # User A deletes project cleanly (Section 12.2 data retention)
    test_app.dependency_overrides[get_current_user] = lambda: user_a
    assert run_request(test_app, "DELETE", f"/api/v1/projects/{p_id}").status_code == 204
    assert run_request(test_app, "GET", f"/api/v1/projects/{p_id}").status_code == 404
