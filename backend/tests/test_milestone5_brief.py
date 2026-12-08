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


def test_end_to_end_brief_generation_editing_versioning_and_pdf_export(test_app):
    user_a = AuthenticatedUser(user_id=uuid4(), email="anirudha@rightclick.example")
    user_b = AuthenticatedUser(user_id=uuid4(), email="other@rightclick.example")
    test_app.dependency_overrides[get_current_user] = lambda: user_a

    stub = AIExtractionResult(
        project_type="catalogue_ecommerce",
        project_type_label="Clothing store website",
        stated_objective="Display clothing products online.",
        requirements=[
            ExtractedRequirementCandidate(
                item="Product display",
                category="feature",
                status="confirmed",
                explanation="Client explicitly stated displaying products.",
                priority="medium",
                evidence_quote="display my products",
            ),
            ExtractedRequirementCandidate(
                item="Online purchasing",
                category="decision",
                status="ambiguous",
                explanation="Displaying products does not establish online checkout.",
                priority="high",
                evidence_quote="display my products",
            ),
        ],
    )
    test_app.dependency_overrides[get_ai_adapter] = lambda: StubAIAdapter(stub)

    original = "I own a clothing store & want a website to display my products."
    create_resp = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        json={"business_name": "Loom & Co", "original_request": original},
    )
    project_id = create_resp.json()["project_id"]

    assert run_request(test_app, "POST", f"/api/v1/projects/{project_id}/analyze").status_code == 200

    # 1. Generate Brief v1
    gen_resp = run_request(test_app, "POST", f"/api/v1/projects/{project_id}/brief")
    assert gen_resp.status_code == 201
    brief_v1 = gen_resp.json()
    assert brief_v1["version"] == 1
    assert brief_v1["approval_status"] == "draft"
    assert len(brief_v1["content"]["confirmed_scope"]) == 1
    assert brief_v1["content"]["confirmed_scope"][0]["item"] == "Product display"
    assert len(brief_v1["content"]["to_be_confirmed"]) >= 1
    assert len(brief_v1["content"]["deliverables_checklist"]) >= 2

    # 2. Human edits brief & approves it explicitly
    edited_content = brief_v1["content"]
    edited_content["overview"] = "Reviewed brief for Loom & Co clothing showcase website."
    edited_content["deliverables_checklist"][0]["checked"] = True
    edited_content["team_notes"] = "Estimate 2 weeks after client supplies product photos."

    patch_resp = run_request(
        test_app,
        "PATCH",
        f"/api/v1/projects/{project_id}/brief",
        json={"content": edited_content, "approval_status": "approved"},
    )
    assert patch_resp.status_code == 200
    patched = patch_resp.json()
    assert patched["approval_status"] == "approved"
    assert patched["content"]["team_notes"] == "Estimate 2 weeks after client supplies product photos."
    assert patched["content"]["deliverables_checklist"][0]["checked"] is True

    # Project status reflects explicit human approval; original_request stays immutable
    proj = run_request(test_app, "GET", f"/api/v1/projects/{project_id}").json()
    assert proj["status"] == "approved"
    assert proj["original_request"] == original

    # 3. Export PDF via ReportLab (handles XML special chars like `&` cleanly!)
    pdf_resp = run_request(test_app, "GET", f"/api/v1/projects/{project_id}/export")
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content.startswith(b"%PDF-")
    assert len(pdf_resp.content) > 1000

    # 3b. Export Markdown brief (Section 9.1)
    md_resp = run_request(test_app, "GET", f"/api/v1/projects/{project_id}/export?format=markdown")
    assert md_resp.status_code == 200
    assert "text/markdown" in md_resp.headers["content-type"]
    assert "Right Click AI" in md_resp.text
    assert "Confirmed Scope" in md_resp.text

    # 3c. Manual requirement addition (Section 15 risk mitigation)
    manual_resp = run_request(
        test_app,
        "POST",
        f"/api/v1/projects/{project_id}/requirements",
        json={
            "item": "WhatsApp enquiry link",
            "category": "functional",
            "status": "confirmed",
            "priority": "medium",
            "explanation": "Requested during discovery follow-up call.",
            "source_note": "Client confirmed WhatsApp button on call.",
        },
    )
    assert manual_resp.status_code == 201
    manual_req = manual_resp.json()
    assert manual_req["category"] == "functional"
    assert any(ev["source_type"] == "human_review" for ev in manual_req["evidence_items"])

    # 4. Regenerate creates v2 while preserving v1 in version history
    v2_resp = run_request(test_app, "POST", f"/api/v1/projects/{project_id}/brief")
    assert v2_resp.status_code == 201
    assert v2_resp.json()["version"] == 2
    assert v2_resp.json()["approval_status"] == "draft"

    state = run_request(test_app, "GET", f"/api/v1/projects/{project_id}/brief").json()
    assert len(state["versions"]) == 2
    assert state["latest_brief"]["version"] == 2

    # 5. Cross-user access control on brief & export
    test_app.dependency_overrides[get_current_user] = lambda: user_b
    assert run_request(test_app, "GET", f"/api/v1/projects/{project_id}/brief").status_code == 404
    assert run_request(test_app, "GET", f"/api/v1/projects/{project_id}/export").status_code == 404
