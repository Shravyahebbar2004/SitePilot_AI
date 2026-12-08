from fastapi import APIRouter

from app.core.config import get_settings
from app.core.database import check_database_connection
from app.schemas.project import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    settings = get_settings()
    db_ok, db_detail = check_database_connection()
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        service=settings.app_name,
        database="connected" if db_ok else "disconnected",
        database_detail=db_detail,
        auth_configured=bool(settings.supabase_url and settings.supabase_anon_key),
        ai_configured=bool(settings.gemini_api_key),
    )
