from functools import lru_cache
import os

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    dev_mode: bool = True
    database_url: str = "sqlite+aiosqlite:///./class_tracker.db"

    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_jwt_secret: str = "dev-local-secret-key-at-least-32-chars-long"

    class_join_code: str = "CLASS-2026"
    teacher_invite_code: str = "TEACH-2026"
    cron_secret: str = ""
    enable_scheduler: bool | None = None

    eod_sweep_interval_minutes: int = 15
    eod_reminder_hours_before: int = 2
    cors_origins: str = "http://localhost:3005,http://127.0.0.1:3005"

    @property
    def normalized_database_url(self) -> str:
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+asyncpg://", 1)
        if url.startswith("postgresql://") and "+asyncpg" not in url:
            return url.replace("postgresql://", "postgresql+asyncpg://", 1)
        return url

    @property
    def is_serverless(self) -> bool:
        return os.getenv("VERCEL") == "1"

    @property
    def should_run_scheduler(self) -> bool:
        if self.enable_scheduler is not None:
            return self.enable_scheduler
        return not self.is_serverless

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip().rstrip("/")
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()
