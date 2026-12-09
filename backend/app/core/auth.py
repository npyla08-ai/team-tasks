from datetime import timedelta
import secrets

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.time_utils import ensure_utc, utcnow
from app.models.db_models import Profile, UserSession

bearer_scheme = HTTPBearer(auto_error=False)


async def create_user_session(db: AsyncSession, user_id: str, ttl_days: int = 14) -> UserSession:
    """Create a database-backed session token (no JWT)."""
    now = utcnow()
    session = UserSession(
        token=secrets.token_urlsafe(32),
        user_id=user_id,
        created_at=now,
        expires_at=now + timedelta(days=ttl_days),
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)
    return session


async def get_current_token(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> str:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials missing",
        )
    return credentials.credentials


async def get_current_user(
    token: str = Depends(get_current_token),
    db: AsyncSession = Depends(get_db),
) -> Profile:
    res = await db.execute(select(UserSession).where(UserSession.token == token))
    session = res.scalar_one_or_none()
    if session is None or ensure_utc(session.expires_at) < utcnow():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session. Please sign in again.",
        )

    prof_res = await db.execute(select(Profile).where(Profile.id == session.user_id))
    profile = prof_res.scalar_one_or_none()
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User profile not found",
        )
    return profile


async def require_teacher(current_user: Profile = Depends(get_current_user)) -> Profile:
    if current_user.role != "teacher":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Teacher role required for this action",
        )
    return current_user


async def require_student(current_user: Profile = Depends(get_current_user)) -> Profile:
    if current_user.role != "student":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student role required for this action",
        )
    return current_user
