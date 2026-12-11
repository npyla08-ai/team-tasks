from urllib.parse import urlencode, urlsplit

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import create_user_session, get_current_token, get_current_user
from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.github_oauth import (
    GitHubUserInfo,
    exchange_github_code,
    sign_oauth_state,
    verify_oauth_state,
)
from app.models.db_models import Batch, Notification, Profile, StudentSignupRequest, UserSession
from app.schemas.schemas import (
    AuthResponse,
    DemoAccountOut,
    GitHubAuthUrlOut,
    GitHubCallbackRequest,
    GitHubCallbackResponse,
    GitHubDevSimulateRequest,
    LoginRequest,
    ProfileOut,
    ProfileSetupRequest,
    StudentSignupRequestOut,
    TeacherRegisterRequest,
)

router = APIRouter(prefix="/api", tags=["auth"])


def _oauth_state_secret(settings: Settings) -> str:
    return (
        settings.github_oauth_state_secret
        or settings.github_client_secret
        or settings.supabase_jwt_secret
    )


def _is_allowed_redirect_uri(redirect_uri: str, settings: Settings) -> bool:
    parsed = urlsplit(redirect_uri)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False
    origin = f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
    if origin in settings.cors_origin_list:
        return True
    host = (parsed.hostname or "").lower()
    if host in ("localhost", "127.0.0.1"):
        return True
    if parsed.scheme == "https" and host.startswith("team-tasks") and host.endswith(".vercel.app"):
        return True
    return False


async def _to_profile_out(db: AsyncSession, profile: Profile) -> ProfileOut:
    batch_name: str | None = None
    if profile.batch_id:
        res = await db.execute(select(Batch.name).where(Batch.id == profile.batch_id))
        batch_name = res.scalar_one_or_none()
    out = ProfileOut.model_validate(profile)
    return out.model_copy(update={"batch_name": batch_name})


@router.get("/me", response_model=ProfileOut)
async def get_me(
    current_user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProfileOut:
    return await _to_profile_out(db, current_user)


@router.patch("/me/profile", response_model=ProfileOut)
async def update_my_profile(
    payload: ProfileSetupRequest,
    current_user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProfileOut:
    """Allow authenticated users (especially newly approved students) to set their display name."""
    current_user.full_name = payload.full_name.strip()
    if payload.roll_number is not None:
        current_user.roll_number = payload.roll_number.strip() or None
    current_user.needs_name_setup = False
    await db.commit()
    await db.refresh(current_user)
    return await _to_profile_out(db, current_user)


@router.post("/auth/login", response_model=AuthResponse)
async def login(
    payload: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    if payload.role == "student":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Student sign-in uses GitHub only. Please click Continue with GitHub.",
        )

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
    matched = next((p for p in candidates if p.password and p.password == payload.password), None)
    if matched is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid name/email or password",
        )

    session = await create_user_session(db, matched.id)
    return AuthResponse(access_token=session.token, profile=await _to_profile_out(db, matched))


@router.post("/auth/dev-demo-login", response_model=AuthResponse)
async def dev_demo_login(
    payload: LoginRequest,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    """Dev-only 1-click demo login endpoint when DEV_MODE=true."""
    if not settings.dev_mode:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not available")
    ident = payload.identifier.strip().lower()
    res = await db.execute(
        select(Profile).where(
            Profile.role == payload.role,
            or_(
                func.lower(Profile.email) == ident,
                func.lower(Profile.full_name) == ident,
            ),
        )
    )
    matched = res.scalar_one_or_none()
    if matched is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Demo account not found")
    session = await create_user_session(db, matched.id)
    return AuthResponse(access_token=session.token, profile=await _to_profile_out(db, matched))


async def _complete_github_login(
    db: AsyncSession,
    gh: GitHubUserInfo,
) -> GitHubCallbackResponse:
    """Shared handler for GitHub OAuth and dev-simulator: sign in approved students or create/update signup request."""
    res = await db.execute(select(Profile).where(Profile.github_id == gh.github_id))
    profile = res.scalar_one_or_none()

    # Fallback match by verified email if teacher pre-created account without github_id
    if profile is None:
        email_res = await db.execute(
            select(Profile).where(func.lower(Profile.email) == gh.github_email.lower())
        )
        by_email = email_res.scalar_one_or_none()
        if by_email is not None:
            if by_email.role == "teacher":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="This GitHub email belongs to a teacher account. Please use Teacher Login.",
                )
            if by_email.github_id is None:
                by_email.github_id = gh.github_id
                by_email.github_username = gh.github_username
                by_email.github_email = gh.github_email
                profile = by_email

    if profile is not None:
        if profile.role != "student":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This GitHub account is not linked to a student profile.",
            )
        profile.github_username = gh.github_username
        profile.github_email = gh.github_email
        await db.commit()
        await db.refresh(profile)
        session = await create_user_session(db, profile.id)
        return GitHubCallbackResponse(
            status="authenticated",
            access_token=session.token,
            profile=await _to_profile_out(db, profile),
        )

    req_res = await db.execute(
        select(StudentSignupRequest).where(StudentSignupRequest.github_id == gh.github_id)
    )
    req = req_res.scalar_one_or_none()

    if req is not None and req.status == "rejected":
        return GitHubCallbackResponse(
            status="rejected",
            request=StudentSignupRequestOut.model_validate(req),
        )

    is_new_pending = False
    if req is None:
        req = StudentSignupRequest(
            github_id=gh.github_id,
            github_username=gh.github_username,
            github_email=gh.github_email,
            github_name=gh.github_name,
            avatar_url=gh.avatar_url,
            status="pending",
        )
        db.add(req)
        is_new_pending = True
    else:
        was_not_pending = req.status != "pending"
        req.github_username = gh.github_username
        req.github_email = gh.github_email
        req.github_name = gh.github_name
        req.avatar_url = gh.avatar_url
        req.status = "pending"
        is_new_pending = was_not_pending

    await db.flush()

    if is_new_pending:
        teachers_res = await db.execute(select(Profile.id).where(Profile.role == "teacher"))
        for teacher_id in teachers_res.scalars().all():
            db.add(
                Notification(
                    recipient_id=teacher_id,
                    type="signup_request",
                    title=f"GitHub Join Request: {gh.github_name} (@{gh.github_username})",
                    body=f"Email: {gh.github_email} · GitHub ID: {gh.github_id}. Review and approve in Manage Students.",
                    link_path="/teacher/students",
                )
            )

    await db.commit()
    await db.refresh(req)
    return GitHubCallbackResponse(
        status="pending_approval",
        request=StudentSignupRequestOut.model_validate(req),
    )


@router.get("/auth/github/url", response_model=GitHubAuthUrlOut)
async def get_github_auth_url(
    redirect_uri: str = Query(..., min_length=1),
    settings: Settings = Depends(get_settings),
) -> GitHubAuthUrlOut:
    if not _is_allowed_redirect_uri(redirect_uri, settings):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Redirect URI is not an allowed frontend origin",
        )

    state = sign_oauth_state(_oauth_state_secret(settings))

    if settings.github_client_id and settings.github_client_secret:
        params = urlencode(
            {
                "client_id": settings.github_client_id,
                "redirect_uri": redirect_uri,
                "scope": "read:user user:email",
                "state": state,
            }
        )
        return GitHubAuthUrlOut(url=f"https://github.com/login/oauth/authorize?{params}")

    if settings.dev_mode:
        parsed = urlsplit(redirect_uri)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        params = urlencode({"redirect_uri": redirect_uri, "state": state})
        return GitHubAuthUrlOut(url=f"{origin}/auth/github/dev?{params}")

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="GitHub OAuth is not configured on the server (missing GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).",
    )


@router.post("/auth/github/callback", response_model=GitHubCallbackResponse)
async def github_oauth_callback(
    payload: GitHubCallbackRequest,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> GitHubCallbackResponse:
    if not settings.github_client_id or not settings.github_client_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GitHub OAuth is not configured on the server.",
        )
    if not _is_allowed_redirect_uri(payload.redirect_uri, settings):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid redirect URI",
        )
    if not verify_oauth_state(_oauth_state_secret(settings), payload.state):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired GitHub login state. Please try again.",
        )

    gh = await exchange_github_code(
        client_id=settings.github_client_id,
        client_secret=settings.github_client_secret,
        code=payload.code,
        redirect_uri=payload.redirect_uri,
    )
    return await _complete_github_login(db, gh)


@router.post("/auth/github/dev-simulate", response_model=GitHubCallbackResponse)
async def github_oauth_dev_simulate(
    payload: GitHubDevSimulateRequest,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> GitHubCallbackResponse:
    """Dev-only GitHub OAuth simulator used when DEV_MODE=true and GitHub OAuth keys are not yet configured."""
    if not settings.dev_mode or (settings.github_client_id and settings.github_client_secret):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not available")
    if not _is_allowed_redirect_uri(payload.redirect_uri, settings):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid redirect URI",
        )
    if not verify_oauth_state(_oauth_state_secret(settings), payload.state):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired login state. Please try again.",
        )

    gh = GitHubUserInfo(
        github_id=payload.github_id.strip(),
        github_username=payload.github_username.strip().lstrip("@"),
        github_email=payload.github_email.strip().lower(),
        github_name=payload.github_name.strip() or payload.github_username.strip().lstrip("@"),
        avatar_url="",
    )
    return await _complete_github_login(db, gh)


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
