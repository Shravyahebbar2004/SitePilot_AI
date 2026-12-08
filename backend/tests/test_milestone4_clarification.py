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


def test_clarification_questions_answers_and_traceable_revalidation(test_app):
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
                item="Online purchasing vs catalogue only",
                category="decision",
                status="ambiguous",
                explanation="Display products does not confirm checkout.",
                priority="high",
                evidence_quote="display my products",
            ),
            ExtractedRequirementCandidate(
                item="Payment method",
                category="decision",
                status="missing",
                explanation="No payment method supplied.",
                priority="high",
                evidence_quote=None,
            ),
        ],
    )
    test_app.dependency_overrides[get_ai_adapter] = lambda: StubAIAdapter(stub)

    original = "I own a clothing store and want a website to display my products."
    create_resp = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        json={"business_name": "Loom Apparel", "original_request": original},
    )
    project_id = create_resp.json()["project_id"]

    # 1. Analyze generates prioritized questions strictly for open items (not confirmed Product display)
    analyze_resp = run_request(test_app, "POST", f"/api/v1/projects/{project_id}/analyze")
    assert analyze_resp.status_code == 200

    q_resp = run_request(test_app, "GET", f"/api/v1/projects/{project_id}/questions")
    assert q_resp.status_code == 200
    q_body = q_resp.json()
    assert q_body["total"] >= 2
    assert q_body["open_count"] == q_body["total"]
    assert all(q["related_requirement_item"] != "Product display" for q in q_body["questions"])

    payment_q = next(q for q in q_body["questions"] if "payment" in q["question_text"].lower())
    assert payment_q["priority"] == "high"
    payment_q_id = payment_q["question_id"]
    payment_req_id = payment_q["related_requirement_id"]

    # 2. Edit question wording before sending to client
    edit_resp = run_request(
        test_app,
        "PATCH",
        f"/api/v1/questions/{payment_q_id}",
        json={"question_text": "Which payment methods should customers use at checkout?"},
    )
    assert edit_resp.status_code == 200
    assert edit_resp.json()["question_text"] == "Which payment methods should customers use at checkout?"

    # 3. Record TWO client answer revisions (answer history preserved!)
    ans1 = run_request(
        test_app,
        "POST",
        f"/api/v1/questions/{payment_q_id}/answer",
        json={"answer_text": "UPI and cash on delivery only."},
    )
    assert ans1.status_code == 201

    ans2 = run_request(
        test_app,
        "POST",
        f"/api/v1/questions/{payment_q_id}/answer",
        json={"answer_text": "UPI, credit/debit cards via Razorpay, and cash on delivery."},
    )
    assert ans2.status_code == 201

    q_after_ans = run_request(test_app, "GET", f"/api/v1/projects/{project_id}/questions").json()
    updated_payment_q = next(q for q in q_after_ans["questions"] if q["question_id"] == payment_q_id)
    assert len(updated_payment_q["answers"]) == 2
    assert updated_payment_q["status"] == "answered"

    # 4. Revalidate project — attaches latest client answer as verified `client_answer` evidence
    reval_resp = run_request(test_app, "POST", f"/api/v1/projects/{project_id}/reanalyze")
    assert reval_resp.status_code == 200
    reval = reval_resp.json()
    assert payment_req_id in reval["updated_requirement_ids"]
    assert reval["newly_attached_answers"] == 1

    payment_req = next(
        r for r in reval["analysis"]["requirements"] if r["requirement_id"] == payment_req_id
    )
    assert payment_req["status"] == "confirmed"
    assert any(
        ev["source_type"] == "client_answer"
        and ev["is_verified"] is True
        and "Razorpay" in ev["source_text"]
        for ev in payment_req["evidence_items"]
    )

    # 5. Calling reanalyze again is idempotent (no duplicate evidence rows)
    reval_again = run_request(test_app, "POST", f"/api/v1/projects/{project_id}/reanalyze").json()
    assert reval_again["newly_attached_answers"] == 0

    # 6. Cross-user access control on questions & reanalyze
    test_app.dependency_overrides[get_current_user] = lambda: user_b
    assert run_request(test_app, "GET", f"/api/v1/projects/{project_id}/questions").status_code == 404
    assert (
        run_request(
            test_app,
            "POST",
            f"/api/v1/questions/{payment_q_id}/answer",
            json={"answer_text": "Unauthorized answer"},
        ).status_code
        == 404
    )
    assert run_request(test_app, "POST", f"/api/v1/projects/{project_id}/reanalyze").status_code == 404
