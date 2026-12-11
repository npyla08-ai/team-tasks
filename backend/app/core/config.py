from functools import lru_cache
import os
from urllib.parse import parse_qsl, quote, unquote, urlencode, urlsplit, urlunsplit

from pydantic_settings import BaseSettings, SettingsConfigDict


def _encode_userinfo_in_db_url(url: str) -> str:
    """Safely percent-encode special characters (like '@', '#', ':') in DB passwords."""
    if "://" not in url or "@" not in url:
        return url
    scheme, rest = url.split("://", 1)
    if "/" in rest:
        authority, path_and_query = rest.split("/", 1)
        suffix = f"/{path_and_query}"
    else:
        authority, suffix = rest, ""

    if "@" not in authority:
        return url

    userinfo, hostport = authority.rsplit("@", 1)
    if ":" in userinfo:
        username, password = userinfo.split(":", 1)
        safe_user = quote(unquote(username), safe="")
        safe_pass = quote(unquote(password), safe="")
        encoded_userinfo = f"{safe_user}:{safe_pass}"
    else:
        encoded_userinfo = quote(unquote(userinfo), safe="")

    return f"{scheme}://{encoded_userinfo}@{hostport}{suffix}"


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

    github_client_id: str = ""
    github_client_secret: str = ""
    github_oauth_state_secret: str = ""

    eod_sweep_interval_minutes: int = 15
    eod_reminder_hours_before: int = 2
    cors_origins: str = "http://localhost:3005,http://127.0.0.1:3005"

    @property
    def normalized_database_url(self) -> str:
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+psycopg://", 1)
        elif url.startswith("postgresql+asyncpg://"):
            url = url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
        elif url.startswith("postgresql://") and "+psycopg" not in url:
            url = url.replace("postgresql://", "postgresql+psycopg://", 1)

        if url.startswith("postgresql+psycopg://"):
            url = _encode_userinfo_in_db_url(url)
            parts = urlsplit(url)
            unsupported = {"pgbouncer", "connection_limit", "pool_timeout", "supa", "sslmode"}
            filtered_qs = [
                (k, v)
                for k, v in parse_qsl(parts.query, keep_blank_values=True)
                if k.lower() not in unsupported
            ]
            url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(filtered_qs), parts.fragment))
        return url

    @property
    def db_scheme(self) -> str:
        return self.normalized_database_url.split("://", 1)[0]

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
