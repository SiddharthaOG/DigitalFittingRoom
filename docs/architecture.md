# System Architecture
```mermaid
flowchart TD
 Browser[Browser: React UI + R3F] -->|HTTPS JSON| API[Render FastAPI]
 API --> DB[(Neon PostgreSQL)]
 API --> Mock[Mock Clothsy adapter]
 API -. gated real mode .-> Clothsy[Clothsy API]
 Vercel[Vercel static frontend] --> Browser
```
## Tiers
1. Experience: Vite/React, DOM narrative, one persistent R3F Canvas, Drei Views, native scroll + Lenis/GSAP.
2. Application: FastAPI validates requests, owns session/try-on job lifecycle, provider adapter and status.
3. Data: Neon PostgreSQL stores sessions and try-on results; asyncpg is server-side.
4. Provider: mock currently; real Clothsy gated on verified key and sandbox contract.
## Data flow
Browser creates a session via `POST /session`, starts work via `POST /tryon`, then polls status. API persists state in Neon. A future real adapter owns provider timeouts, bounded retries, idempotency and completion.
## Deploy mapping
- Render `digital-fitting-room-api` → `main` (production).
- Render `digital-fitting-room-backend` → `develop` (staging).
- Vercel project: `digital-fitting-room`. Keep `USE_MOCK_CLOTHSY=true`.
See [frontend](frontend-architecture.md), [backend](backend-architecture.md), [API](api-contract.md), [palette](palette.md).
