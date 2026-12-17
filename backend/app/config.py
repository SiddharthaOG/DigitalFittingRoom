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
    use_mock_clothsy: bool = True
    mock_result_url: str = "https://digital-fitting-room.vercel.app/editorial/mock-tryon-result.webp"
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


settings = Settings()
