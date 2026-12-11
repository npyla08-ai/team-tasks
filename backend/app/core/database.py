from collections.abc import AsyncGenerator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import get_settings


class Base(DeclarativeBase):
    """Base declarative class for all ORM models."""


settings = get_settings()
db_url = settings.normalized_database_url

engine_kwargs: dict = {"echo": False, "future": True}
if db_url.startswith("sqlite"):
    engine_kwargs["connect_args"] = {"check_same_thread": False}
elif db_url.startswith("postgresql"):
    # Psycopg 3 async settings compatible with Supabase PgBouncer transaction pooler
    connect_args: dict = {"prepare_threshold": None}
    if "supabase.com" in db_url or "supabase.co" in db_url:
        connect_args["sslmode"] = "require"
    engine_kwargs["connect_args"] = connect_args
    engine_kwargs["pool_pre_ping"] = True
    if settings.is_serverless:
        engine_kwargs["pool_size"] = 2
        engine_kwargs["max_overflow"] = 2
        engine_kwargs["pool_recycle"] = 300

engine = create_async_engine(db_url, **engine_kwargs)
async_session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Yield an async database session."""
    async with async_session_factory() as session:
        yield session


async def ensure_postgres_schema() -> None:
    """Idempotently ensure class_doubts, GitHub student auth columns, signup requests, and notification types exist on Postgres."""
    if not db_url.startswith("postgresql"):
        return
    async with engine.begin() as conn:
        await conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS public.class_doubts (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
                    topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
                    title TEXT NOT NULL,
                    question TEXT NOT NULL,
                    is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
                    teacher_explanation TEXT NOT NULL DEFAULT '',
                    answered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
                    answered_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
        )
        await conn.execute(
            text("CREATE INDEX IF NOT EXISTS idx_doubts_created ON public.class_doubts(created_at DESC)")
        )
        await conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS public.batches (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    name TEXT NOT NULL UNIQUE,
                    description TEXT NOT NULL DEFAULT '',
                    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
        )
        await conn.execute(text("ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS github_id TEXT"))
        await conn.execute(text("ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS github_username TEXT"))
        await conn.execute(text("ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS github_email TEXT"))
        await conn.execute(
            text("ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS needs_name_setup BOOLEAN NOT NULL DEFAULT FALSE")
        )
        await conn.execute(
            text("ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL")
        )
        await conn.execute(
            text("CREATE INDEX IF NOT EXISTS idx_profiles_batch ON public.profiles(batch_id)")
        )
        await conn.execute(
            text("CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_github_id ON public.profiles(github_id) WHERE github_id IS NOT NULL")
        )
        await conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS public.student_signup_requests (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    github_id TEXT NOT NULL UNIQUE,
                    github_username TEXT NOT NULL,
                    github_email TEXT NOT NULL,
                    github_name TEXT NOT NULL DEFAULT '',
                    avatar_url TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
                    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
                    reviewed_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
        )
        await conn.execute(
            text("CREATE INDEX IF NOT EXISTS idx_signup_requests_status ON public.student_signup_requests(status, created_at DESC)")
        )
        await conn.execute(
            text("ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check")
        )
        await conn.execute(
            text(
                """
                ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (
                    type IN (
                        'topic_published',
                        'eod_reminder',
                        'eod_missed',
                        'student_stuck',
                        'teacher_feedback',
                        'new_doubt',
                        'doubt_answered',
                        'signup_request'
                    )
                )
                """
            )
        )


async def init_db() -> None:
    """Create tables automatically when using SQLite or ensure schema updates on Postgres."""
    if db_url.startswith("sqlite"):
        async with engine.begin() as conn:
            res = await conn.execute(text("SELECT name FROM sqlite_master WHERE type='table' AND name='topics'"))
            has_topics = res.scalar_one_or_none() is not None
            if has_topics:
                cols_res = await conn.execute(text("PRAGMA table_info(topics)"))
                cols = {row[1]: row for row in cols_res.fetchall()}
                needs_reset = (
                    "published_at" not in cols
                    or (cols.get("eod_deadline") is not None and cols["eod_deadline"][3] == 1)
                )
                prof_cols_res = await conn.execute(text("PRAGMA table_info(profiles)"))
                prof_cols = {row[1]: row for row in prof_cols_res.fetchall()}
                if "password" not in prof_cols or "github_id" not in prof_cols or "needs_name_setup" not in prof_cols:
                    needs_reset = True

                if needs_reset:
                    await conn.run_sync(Base.metadata.drop_all)

            await conn.run_sync(Base.metadata.create_all)
            # Add batch_id non-destructively to existing local SQLite profiles table if missing
            prof_cols_after = await conn.execute(text("PRAGMA table_info(profiles)"))
            prof_names = {row[1] for row in prof_cols_after.fetchall()}
            if "batch_id" not in prof_names:
                await conn.execute(text("ALTER TABLE profiles ADD COLUMN batch_id CHAR(32) REFERENCES batches(id) ON DELETE SET NULL"))
    elif settings.dev_mode:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            # Add batch_id non-destructively to existing local SQLite profiles table if missing
            prof_cols_after = await conn.execute(text("PRAGMA table_info(profiles)"))
            prof_names = {row[1] for row in prof_cols_after.fetchall()}
            if "batch_id" not in prof_names:
                await conn.execute(text("ALTER TABLE profiles ADD COLUMN batch_id CHAR(32) REFERENCES batches(id) ON DELETE SET NULL"))
    else:
        await ensure_postgres_schema()
