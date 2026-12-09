from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import create_user_session, get_current_token, get_current_user
from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.models.db_models import Profile, UserSession
from app.schemas.schemas import (
    AuthResponse,
    DemoAccountOut,
    LoginRequest,
    ProfileOut,
    TeacherRegisterRequest,
)

router = APIRouter(prefix="/api", tags=["auth"])


@router.get("/me", response_model=ProfileOut)
async def get_me(current_user: Profile = Depends(get_current_user)) -> Profile:
    return current_user


@router.post("/auth/login", response_model=AuthResponse)
async def login(
    payload: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    ident = payload.identifier.strip().lower()
    res = await db.execute(
        select(Profile).where(
            Profile.role == payload.role,
            or_(
                func.lower(Profile.email) == ident,
                func.lower(Profile.full_name) == ident,
                func.lower(func.coalesce(Profile.roll_number, "")) == ident,
            ),
        )
    )
    candidates = list(res.scalars().all())
    matched = next((p for p in candidates if p.password == payload.password), None)
    if matched is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid name/email or password",
        )

    session = await create_user_session(db, matched.id)
    return AuthResponse(access_token=session.token, profile=ProfileOut.model_validate(matched))


@router.post("/auth/teacher-register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register_teacher(
    payload: TeacherRegisterRequest,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    if payload.invite_code.strip() != settings.teacher_invite_code:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid teacher invite code",
        )

    email = payload.email.strip().lower()
    existing = await db.execute(select(Profile).where(func.lower(Profile.email) == email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email already exists",
        )

    teacher = Profile(
        full_name=payload.full_name.strip(),
        email=email,
        password=payload.password,
        role="teacher",
        roll_number=None,
    )
    db.add(teacher)
    await db.commit()
    await db.refresh(teacher)

    session = await create_user_session(db, teacher.id)
    return AuthResponse(access_token=session.token, profile=ProfileOut.model_validate(teacher))


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    token: str = Depends(get_current_token),
    db: AsyncSession = Depends(get_db),
) -> None:
    await db.execute(delete(UserSession).where(UserSession.token == token))
    await db.commit()


@router.get("/auth/demo-accounts", response_model=list[DemoAccountOut])
async def list_demo_accounts(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[DemoAccountOut]:
    if not settings.dev_mode:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not available")
    result = await db.execute(select(Profile).order_by(Profile.role.desc(), Profile.full_name.asc()))
    profiles = list(result.scalars().all())
    return [
        DemoAccountOut(
            id=p.id,
            full_name=p.full_name,
            email=p.email,
            role=p.role,  # type: ignore[arg-type]
            roll_number=p.roll_number,
            password=p.password,
        )
        for p in profiles
    ]
