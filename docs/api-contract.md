# API Contract (current main)
Production base: `https://digital-fitting-room-api.onrender.com`; staging: `https://digital-fitting-room-backend.onrender.com`.
## POST /session
Request: `{ "person_image_base64": "<base64 image or data URI>" }`
Response 201: `{ "session_id": "UUID" }`
## POST /tryon
Request: `{ "session_id": "UUID", "garment_id": "garment-001" }`
Response 202: `{ "status": "processing" }`
## GET /tryon/{session_id}/status
Response: `{ "status": "processing | done | failed", "result_url": null, "fit_score": null }`
## Errors
Current FastAPI validation/HTTP errors use the default `detail` envelope. Target future normalized envelope: `{ "error": "Human-readable summary", "code": "STABLE_MACHINE_CODE" }`. This is not yet implemented.
## Future, not implemented
`POST /concierge/ask` may provide grounded Q&A with session/garment context. Define schema, rate limits, auth, privacy and retention before implementation; never promise sizing certainty.
