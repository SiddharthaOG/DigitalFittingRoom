from datetime import UTC, datetime

from fastapi import FastAPI

app = FastAPI(
    title="DigitalFittingRoom API",
    version="0.1.0",
    description="Orchestration API for the DigitalFittingRoom experience.",
)


@app.get("/health", tags=["operations"])
async def health() -> dict[str, str]:
    return {"status": "ok", "timestamp": datetime.now(UTC).isoformat()}
