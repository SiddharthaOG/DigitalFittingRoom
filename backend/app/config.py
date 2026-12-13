from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[1] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    clothsy_api_key: str = ""
    database_url: str = ""
    segment_person: bool = False
    clothsy_mock: bool = True
    poll_interval_ms: int = 2500
    tryon_timeout_ms: int = 180_000


settings = Settings()
