from functools import lru_cache
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Right Click AI API"
    app_env: str = "development"
    cors_origins: str = "http://localhost:5173"

    # Database (Supabase PostgreSQL)
    database_url: str = ""

    # Supabase Auth
    supabase_url: str = ""
    supabase_anon_key: str = ""

    # Gemini API (Milestone 2+)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3-flash-preview"

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        if not value:
            return value
        # Allow standard postgresql:// or postgres:// URLs from Supabase dashboard
        if value.startswith("postgres://"):
            return value.replace("postgres://", "postgresql+psycopg://", 1)
        if value.startswith("postgresql://") and "+psycopg" not in value:
            return value.replace("postgresql://", "postgresql+psycopg://", 1)
        return value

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
