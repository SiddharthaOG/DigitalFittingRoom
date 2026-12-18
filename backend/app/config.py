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
    database_ssl: bool = True
    clothsy_api_key: str = ""
    clothsy_base_url: str = "https://api.clothsyai.fabricvton.com"
    clothsy_mock: bool = True
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    db_pool_min_size: int = 0
    db_pool_max_size: int = 3
    image_max_bytes: int = 10 * 1024 * 1024
    request_max_bytes: int = 14 * 1024 * 1024
    session_ttl_hours: int = 24
    provider_image_ttl_hours: int = 24
    tryon_ttl_hours: int = 24
    mock_tryon_duration_seconds: int = 5
    provider_max_elapsed_seconds: float = 35.0


settings = Settings()
