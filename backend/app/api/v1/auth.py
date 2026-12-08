from fastapi import APIRouter, Depends

from app.schemas.project import AuthenticatedUser
from app.services.access_service import get_current_user

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/me", response_model=AuthenticatedUser)
def get_me(current_user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
    return current_user
