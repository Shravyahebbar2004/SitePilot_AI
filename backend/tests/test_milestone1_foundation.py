import asyncio
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.main import create_app
from app.schemas.project import AuthenticatedUser
from app.services.access_service import get_current_user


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


def test_projects_require_authentication(test_app):
    response = run_request(test_app, "GET", "/api/v1/projects")
    assert response.status_code == 401


def test_create_list_get_and_isolate_projects(test_app):
    user_a = AuthenticatedUser(user_id=uuid4(), email="anirudha@rightclick.example")
    user_b = AuthenticatedUser(user_id=uuid4(), email="other@rightclick.example")

    test_app.dependency_overrides[get_current_user] = lambda: user_a

    original_text = "  I need a modern website for my bakery to display pastries.\n"
    create_resp = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        json={
            "business_name": "Sunrise Bakery",
            "business_type": "bakery",
            "original_request": original_text,
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["original_request"] == original_text
    assert created["status"] == "draft"
    assert created["client"]["name"] == "Sunrise Bakery"

    project_id = created["project_id"]

    # User A can list and retrieve their project
    list_resp = run_request(test_app, "GET", "/api/v1/projects")
    assert list_resp.status_code == 200
    assert list_resp.json()["total"] == 1

    get_resp = run_request(test_app, "GET", f"/api/v1/projects/{project_id}")
    assert get_resp.status_code == 200
    assert get_resp.json()["project_id"] == project_id

    # User B cannot list or access User A's project (cross-project access control)
    test_app.dependency_overrides[get_current_user] = lambda: user_b

    list_b = run_request(test_app, "GET", "/api/v1/projects")
    assert list_b.status_code == 200
    assert list_b.json()["total"] == 0

    get_b = run_request(test_app, "GET", f"/api/v1/projects/{project_id}")
    assert get_b.status_code == 404


def test_blank_original_request_rejected(test_app):
    user_a = AuthenticatedUser(user_id=uuid4(), email="shravya@rightclick.example")
    test_app.dependency_overrides[get_current_user] = lambda: user_a

    resp = run_request(
        test_app,
        "POST",
        "/api/v1/projects",
        json={"original_request": "   \n\t  "},
    )
    assert resp.status_code == 422
