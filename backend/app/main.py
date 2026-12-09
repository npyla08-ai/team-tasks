from contextlib import asynccontextmanager
import traceback
from urllib.parse import urlsplit

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import async_session_factory, get_db, init_db
from app.routers import auth, notifications, progress, teacher, topics
from app.schemas.schemas import EodSweepResultOut
from app.services.eod_tracker import run_eod_sweep
from app.services.seed import seed_demo_data


async def _scheduled_eod_job() -> None:
    async with async_session_factory() as session:
        await run_eod_sweep(session)


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    await init_db()
    if settings.dev_mode:
        async with async_session_factory() as session:
            await seed_demo_data(session)

    scheduler: AsyncIOScheduler | None = None
    if settings.should_run_scheduler:
        scheduler = AsyncIOScheduler()
        scheduler.add_job(
            _scheduled_eod_job,
            "interval",
            minutes=settings.eod_sweep_interval_minutes,
            id="eod_sweep_job",
            replace_existing=True,
        )
        scheduler.start()
    try:
        yield
    finally:
        if scheduler is not None:
            scheduler.shutdown(wait=False)


settings = get_settings()
app = FastAPI(
    title="Class Progress & Daily Understanding Tracker",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=r"https://team-tasks.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(topics.router)
app.include_router(progress.router)
app.include_router(teacher.router)
app.include_router(notifications.router)


@app.get("/")
async def root() -> dict[str, str]:
    return {"status": "ok", "service": "ClassTrack API"}


@app.get("/api/health")
async def health_check(db: AsyncSession = Depends(get_db)) -> dict[str, str | bool | int | None]:
    db_connected = False
    db_error: str | None = None
    db_trace: str | None = None

    parsed = urlsplit(settings.normalized_database_url)
    host = parsed.hostname or ""
    host_parts = host.split(".")
    masked_host = (
        f"{host_parts[0][:4]}***.{'.'.join(host_parts[1:])}"
        if len(host_parts) > 1
        else host[:4]
    )

    try:
        await db.execute(text("SELECT COUNT(*) FROM profiles"))
        db_connected = True
    except Exception as exc:
        db_error = f"{type(exc).__name__}: {str(exc)[:200]}"
        db_trace = traceback.format_exc()[-500:]

    return {
        "status": "ok" if db_connected else "degraded",
        "dev_mode": settings.dev_mode,
        "serverless": settings.is_serverless,
        "db_scheme": settings.db_scheme,
        "db_host": masked_host,
        "db_port": parsed.port,
        "db_connected": db_connected,
        "db_error": db_error,
        "db_trace": db_trace,
    }


@app.get("/api/cron/eod-sweep", response_model=EodSweepResultOut, tags=["cron"])
async def cron_eod_sweep(
    authorization: str | None = Header(default=None),
    app_settings: Settings = Depends(get_settings),
    db: AsyncSession = Depends(get_db),
) -> EodSweepResultOut:
    """Vercel Cron endpoint for daily pending/EOD notifications in serverless deployments."""
    if app_settings.cron_secret:
        expected = f"Bearer {app_settings.cron_secret}"
        if authorization != expected:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid cron secret",
            )
    return await run_eod_sweep(db)
