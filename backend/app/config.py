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
    # Confirm the exact origin and API contract against the Clothsy sandbox before use.
    clothsy_base_url: str = ""
    use_mock_clothsy: bool = True
    mock_result_url: str = (
        "https://digital-fitting-room.vercel.app/editorial/mock-tryon-result.webp"
    )
    cors_origins: list[str] = [
        "https://digital-fitting-room.vercel.app",
        "https://digital-fitting-room-siddharthaog.vercel.app",
        "https://digital-fitting-room-git-main-siddharthaog.vercel.app",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    cors_origin_regex: str = r"^https://digital-fitting-room-(?:[a-z0-9]+|git-[a-z0-9-]+-[a-z0-9]+)-siddharthaog\.vercel\.app$"
    db_pool_min_size: int = 1
    db_pool_max_size: int = 10
    # Clothsy API upload limit is 4 MB per JPEG/PNG.
    image_max_bytes: int = 4 * 1024 * 1024
    session_ttl_hours: int = 24
    provider_image_ttl_hours: int = 24
    provider_image_expiry_safety_seconds: int = 300
    provider_connect_timeout_seconds: float = 4.0
    provider_read_timeout_seconds: float = 22.0
    provider_write_timeout_seconds: float = 18.0
    provider_pool_timeout_seconds: float = 4.0
    provider_max_attempts: int = 3
    provider_max_submission_attempts: int = 3
    provider_max_elapsed_seconds: float = 35.0
    mock_tryon_duration_seconds: int = 5


settings = Settings()
