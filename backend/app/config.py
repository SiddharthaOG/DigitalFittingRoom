from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[1] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    database_url: str = ""
    clothsy_api_key: str = ""
    clothsy_mock: bool = True
    cors_origins: list[str] = ["*"]
    db_pool_min_size: int = 1
    db_pool_max_size: int = 10


settings = Settings()
