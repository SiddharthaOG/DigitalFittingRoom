# M7 - Expansion specifications

M7 defines the next product and platform increments for Digital Fitting Room: a persistent wardrobe, evidence-backed fit visualisation, and an editorial runway experience. This is a specification milestone. It does not add these product features or change the production API.

## Current platform baseline

The existing product is a client-rendered React/Three.js experience backed by FastAPI, PostgreSQL on Neon, Vercel, Render, and a server-side Clothsy adapter. The current API has a public garment catalogue, 24-hour consented sessions, session-scoped custom garment uploads, idempotent try-on jobs, result URLs, catalogue size-chart metadata, and a deterministic catalogue-aware Concierge.

The following boundaries shape the designs below:

- There is no shopper account or authentication layer. A session is temporary and expires; it is not a durable owner identity.
- `fit_profiles` exists in the database schema, but application code does not currently read or write it.
- `tryon_results.fit_payload` supports zone data, but current production results remain `insufficient_data` with a null overall score and no recommended size when verified measurements are absent.
- Catalogue garments and session-scoped uploaded garments have different lifetimes and ownership semantics. Session uploads are temporary and provider image references expire.
- A completed try-on result URL is not yet a durable, user-owned media library. Provider-hosted result retention and URL lifetime must be established before promising permanent history.
- The Concierge is deterministic and catalogue-backed; it is not an LLM stylist or fit engine.

## 1. Persistent wardrobe

### Product intent

Give a signed-in shopper a private place to save garments they own or want to revisit, organise them, and launch a try-on without re-entering garment details. The wardrobe is separate from the public catalogue and from temporary session uploads.

### Shopper experience

1. Shopper creates an account and verifies their identity.
2. Wardrobe opens to saved items with image, title, category, brand (when known), and source.
3. Shopper can save a public catalogue item, add a garment manually, or upload a garment image with optional metadata and size chart.
4. Shopper can edit metadata, assign categories/tags, mark favourites, and remove an item.
5. A wardrobe item can be selected in the existing try-on flow. The API resolves the owned garment and creates a normal idempotent try-on job.
6. Expired or deleted provider image references are refreshed/re-uploaded through the existing server-side provider boundary before a new job; never assume a stored provider ID remains valid indefinitely.

### Ownership and data model proposal

Introduce an authenticated `users` identity mapping from the selected auth provider's stable subject. Do not use email as the ownership key. Add:

- `wardrobe_items`: UUID primary key, `user_id`, source type (`catalogue`, `user_upload`, `manual`), nullable `catalogue_garment_id`, title, brand, category, style tags, user-entered notes, created/updated timestamps, archived/deleted timestamp.
- `wardrobe_item_media`: UUID, `wardrobe_item_id`, storage object key, media role, MIME type, dimensions, content hash, created timestamp. Store durable media in object storage; do not store raw image bytes in PostgreSQL.
- `wardrobe_item_sizes`: wardrobe item ID, size label, measurement JSON, unit, source/provenance, updated timestamp. Keep user-entered measurements distinguishable from manufacturer-verified chart data.
- `wardrobe_item_tags`: item ID, normalized tag, created timestamp; optionally replace with a JSONB array only if query requirements remain simple.

Use foreign keys and `user_id`-scoped indexes. Enforce owner isolation in the API and database policy layer (Postgres RLS if access paths support it); every read, update, delete, media request, and try-on resolution must verify ownership. Catalogue saves should reference the catalogue row rather than clone provider IDs. Snapshot only fields needed to preserve a shopper's saved display if the catalogue item later changes or is deactivated.

### API shape (proposed)

- `GET /me/wardrobe?cursor=...&limit=...`
- `POST /me/wardrobe` (catalogue reference or manual/upload metadata)
- `GET /me/wardrobe/{item_id}`
- `PATCH /me/wardrobe/{item_id}`
- `DELETE /me/wardrobe/{item_id}` (soft-delete first; retention policy governs media purge)
- `POST /me/wardrobe/{item_id}/media` and `DELETE /me/wardrobe/{item_id}/media/{media_id}`
- Extend `POST /tryons` with an authenticated `wardrobe_item_id` source, mutually exclusive with the existing catalogue and session-garment sources.

Keep provider IDs private. Resolve and refresh provider image references server-side. Do not overload `session_garments`: that table is deliberately session-scoped and cascades with its session.

### Acceptance criteria

- A shopper can save, list, edit, archive/delete, and re-open their own garments across browser sessions.
- Two accounts cannot enumerate, read, modify, delete, or submit another account's wardrobe item by guessing an ID.
- Catalogue saves retain source attribution; uploaded/manual items preserve user-entered provenance.
- Uploads are validated by actual file content, size, dimensions, and MIME; media storage is private and access-controlled.
- A wardrobe-based try-on uses the same consent, idempotency, provider boundary, and job-status contract as existing try-ons.
- Expired provider image references are handled with a visible recoverable state or server-side refresh, not a silent mock fallback.
- Account deletion and item deletion have documented media-retention and provider-cleanup behaviour.

## 2. Fit and measurement heatmaps

### Product intent

Present fit information by garment region only when the system has enough trustworthy evidence to support it. A heatmap is an explanation layer over a validated fit assessment, not a visual decoration or a substitute for measurement accuracy.

### Evidence required before scoring

A scoring release must define and validate, at minimum:

- Body measurements with named anatomical landmarks, units, measurement method, capture date, and provenance (manual, professionally measured, or model-estimated).
- Garment measurements for the selected garment and selected size, including measurement method, size label, unit, and source (manufacturer-verified, measured sample, or user-entered).
- A documented ease/fit model per garment category and fit intent (e.g. slim, regular, relaxed). Do not apply one universal ease threshold to all fabrics and garment types.
- Validation against a representative, consented dataset and physical fit assessments. Report error ranges and confidence calibration by category and body/garment region before exposing a score.
- Versioned algorithm metadata so historical assessments can be explained and reproduced after model changes.

The current catalogue `size_chart` is presentation/reference metadata. It is not proof of complete garment measurements and cannot independently produce a body-to-garment fit score. The current `fit_profiles` table is unused by application code and must not be treated as an implemented profile system.

### Assessment data contract (proposed)

Keep `fit_payload` backward-compatible while versioning the richer assessment. Proposed shape:

- `status`: `estimated`, `insufficient_data`, or `not_supported`.
- `assessment_version`: immutable algorithm/version identifier.
- `overall_score`: nullable; only present when validation and evidence thresholds pass.
- `confidence`: calibrated value/band with a documented meaning, not an arbitrary label.
- `body_measurement_set_id` and `garment_measurement_set_id`: references to immutable, versioned evidence snapshots.
- `zones[]`: stable zone key, display label, fit state (`tight`, `close`, `roomy`, `unknown`), signed ease range/unit where supported, confidence, and reason/evidence references.
- `limitations[]`: explicit missing or low-quality inputs that affect interpretation.

Do not expose raw body measurements in public catalogue endpoints or analytics events. Keep measurement sets private to the account, encrypt sensitive values at rest where supported, minimise retention, and provide deletion/export controls. Separate user-entered values from model-estimated values in both storage and UI.

### Visual behaviour

- Use a neutral garment silhouette with region overlays only for zones returned by the assessment.
- Use a colour-independent label/pattern/icon as well as hue; include a legend and keyboard/screen-reader accessible textual equivalents.
- Unknown zones remain neutral and explicitly labelled `Not enough data`; never interpolate a full-body gradient from a few measured points.
- Show the selected size, measurement units, assessment date/version, confidence, and evidence source.
- Allow shoppers to inspect the reason for each zone. Avoid implying fabric stretch, drape, or movement comfort unless those properties are measured and represented in the evidence.

### API shape (proposed)

- `GET /me/fit-profiles` and `POST/PATCH/DELETE /me/fit-profiles` for authenticated, versioned body measurement sets.
- `POST /tryons/{tryon_id}/fit-assessment` or an internal assessment step that persists an immutable assessment snapshot linked to the try-on.
- Extend `GET /tryons/{tryon_id}` to return the versioned `fit` payload only after a validated assessment exists; otherwise preserve `insufficient_data`.
- `GET /me/fit-assessments/{assessment_id}` for history and explanation, subject to ownership checks.

### Acceptance criteria

- No score, recommended size, or coloured fit zone is emitted when required measurements are absent, stale, incompatible, or below quality thresholds.
- Every non-unknown zone can be traced to body and garment evidence, units, measurement provenance, and an assessment version.
- Validation reports category-level error and confidence calibration on held-out data and physical fit checks; acceptance thresholds are set before a public rollout.
- The same inputs and assessment version reproduce the same result, or the system records any nondeterministic model version and seed needed for audit.
- UI communicates uncertainty and supports non-colour interpretation and accessible text.
- User can inspect, correct, export, and delete their measurement data and associated assessments.

## 3. Editorial runway

### Product intent

Turn selected wardrobe pieces and completed try-on outputs into a curated, cinematic presentation: a sequence of looks with transitions, garment details, and optional shareable presentation. This extends the existing editorial Three.js/GSAP visual language without changing the core try-on workflow.

### Shopper experience

1. Shopper starts a runway from selected wardrobe items or completed try-on results.
2. Shopper arranges looks into a sequence and chooses a presentation template (e.g. studio, seasonal edit, capsule collection).
3. Each look shows garment identity, colourway, selected size where known, and result provenance (live provider result, saved result, or illustrative sample).
4. Shopper previews the sequence, reorders or removes looks, and saves it privately.
5. Shopper may create a read-only share link with explicit visibility, expiry, and revocation controls. Private by default.

### Data model proposal

- `runway_collections`: UUID, `user_id`, title, description, visibility (`private`, `unlisted`, `public`), theme/template, created/updated timestamps, optional published/expiry timestamps.
- `runway_looks`: UUID, collection ID, position, optional wardrobe item ID, optional try-on result ID, caption, presentation metadata. Enforce at least one valid source and verify that referenced records belong to the same user.
- `runway_media`: collection/look ID, durable object-storage key, media type, dimensions, provenance, source hash, created timestamp. Prefer durable app-controlled copies only where rights and provider terms permit; otherwise show an expiry-aware link or regenerate the view.
- `runway_share_tokens`: hashed token, collection ID, scope, expiry, revoked timestamp, created timestamp. Never expose sequential IDs as share secrets.

### Rendering and performance

- Build on the current editorial shell and existing garment/particle scene where practical; do not duplicate the WebGL renderer per look.
- Use one active 3D scene and a lightweight image/metadata rail for inactive looks. Preload only the next look's required assets; release old textures and geometries when leaving a look.
- Provide a static image/list fallback when WebGL is unavailable, reduced motion is enabled, or device performance is constrained.
- Keep keyboard navigation, pause/resume, focus management, reduced-motion support, and a clear exit back to the fitting flow.
- Treat runway as presentation, not as a new try-on generation mode. Reuse completed results; do not submit provider jobs just because a shopper advances to the next look.

### API shape (proposed)

- `GET/POST /me/runways`
- `GET/PATCH/DELETE /me/runways/{runway_id}`
- `POST /me/runways/{runway_id}/looks`, `PATCH /me/runways/{runway_id}/looks/{look_id}`, `DELETE ...`
- `POST /me/runways/{runway_id}/share` and `DELETE /me/runways/{runway_id}/share` for create/revoke; public read route resolves only a valid unexpired token and returns explicitly shareable fields.

### Acceptance criteria

- Runway can be created, reordered, saved, reopened, and deleted by its owner.
- Private is the default; unlisted/public sharing requires an explicit action and can be revoked or expire.
- Every displayed image/claim preserves provenance; illustrative samples are never represented as personal try-on results.
- Runway browsing does not trigger Clothsy requests or alter try-on job state.
- Desktop and mobile have a usable static fallback, reduced-motion mode, keyboard controls, and no horizontal overflow.
- Asset loading is bounded; leaving a look releases no-longer-needed GPU resources and does not accumulate WebGL contexts.

## Recommended delivery order

| Phase | Scope | Why it comes here | Exit gate |
|---|---|---|---|
| 0 | Identity, account lifecycle, consent, retention, private media storage | Required ownership and privacy foundation for all persistent personal data | Authenticated identity is stable; cross-account isolation and deletion tests pass |
| 1 | Persistent wardrobe | Creates the durable garment records that runway and wardrobe-based try-on need | CRUD, media lifecycle, ownership, and try-on integration pass |
| 2 | Measurement profiles and evidence model | Establishes trustworthy inputs before visual scoring | Measurement provenance, validation dataset, and privacy controls approved |
| 3 | Fit assessment engine and heatmap UI | Depends on validated measurements and calibrated scoring | Category-level validation thresholds met; unknown states remain honest |
| 4 | Runway collections and presentation | Can start after wardrobe; saved results and media rights/retention must be resolved | Collection CRUD, provenance, share controls, accessibility, and performance pass |

Runway's basic private presentation can be developed in parallel with phases 2-3 once the wardrobe and durable media contracts are stable. Public sharing should remain gated on rights, privacy, abuse reporting, and revocation controls.

## Cross-cutting platform requirements

- **Identity and isolation:** Current sessions are not accounts. Add authentication before persistent personal collections or measurement profiles. Enforce ownership in every API path and test IDOR/cross-account access.
- **Media lifecycle:** Define object storage, signed URL duration, provider reference refresh, deletion, backup, and retention policies before promising persistence. Keep provider credentials and provider IDs server-side.
- **Consent and privacy:** Separate consent for try-on processing from consent to retain body measurements, wardrobe photos, or publish/share a runway. Provide export and deletion flows.
- **Observability:** Record request IDs, ownership-safe resource IDs, provider status transitions, assessment versions, and asset load failures without logging raw images, body measurements, tokens, or secrets.
- **Compatibility:** Preserve the existing job-oriented try-on API and `insufficient_data` semantics. Add new authenticated resources incrementally; do not repurpose temporary session tables.
- **Operations:** Start with the existing FastAPI/PostgreSQL/object-storage boundaries. Do not introduce Redis/Celery until measured background-work volume or latency requires a queue; media processing and assessment jobs can initially use bounded, observable execution paths.

## M7 completion boundary

M7 is complete when these three expansion areas have agreed product flows, data ownership and retention rules, proposed API/data contracts, accessibility/performance requirements, and measurable acceptance criteria. The specifications above are not implemented features, and none of the proposed endpoints or tables should be presented as live until separately built, reviewed, deployed, and verified.
