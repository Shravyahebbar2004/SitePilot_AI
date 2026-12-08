from uuid import UUID

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings
from app.schemas.project import AuthenticatedUser

bearer_scheme = HTTPBearer(auto_error=False)


class AccessService:
    """
    Verifies Supabase Auth access tokens and enforces project-level permissions.
    Tokens are verified directly against Supabase Auth so both legacy HS256 and
    modern asymmetric (ECC/JWKS) Supabase signing keys work seamlessly.
    """

    @staticmethod
    async def verify_token(token: str) -> AuthenticatedUser:
        settings = get_settings()
        if not settings.supabase_url or not settings.supabase_anon_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase authentication is not configured on the backend.",
            )

        auth_user_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/user"
        headers = {
            "apikey": settings.supabase_anon_key,
            "Authorization": f"Bearer {token}",
        }

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(auth_user_url, headers=headers)
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to reach Supabase Auth service.",
            ) from exc

        if response.status_code != status.HTTP_200_OK:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired authentication token.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        payload = response.json()
        raw_id = payload.get("id")
        if not raw_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authenticated user identity is missing.",
            )

        return AuthenticatedUser(user_id=UUID(raw_id), email=payload.get("email"))


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedUser:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Sign in with your Right Click team account.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return await AccessService.verify_token(credentials.credentials)
