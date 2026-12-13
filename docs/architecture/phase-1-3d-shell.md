# Phase 1 - 3D Shell

## Scope

Phase 1 implements the client-side narrative shell only. The backend remains a health-check scaffold, and all fitting API events are placeholders.

## Four-act composition

The scroll sequence follows the charter's narrative ranges:

| Progress | Act | Composition |
|---|---|---|
| 0-20% | The Problem | Floating garment, dark liminal space, uncertainty in online fashion |
| 20-50% | The Search | Garment moves across the scene; fractured fragments begin to converge; photo/demo selection |
| 50-80% | The Solution | Camera orbit and digital form; narrative continues independently of placeholder work |
| 80-100% | The User | Personal closing frame and fitting-room payoff placeholder |

The four HTML panels are scroll-synchronized through Drei ScrollControls. Camera movement uses useScroll progress. Scene elements remain independent of network work.

## Placeholder event contract

The scene emits one-shot development events in this order:

1. At 25%, emit POST /session when a demo profile or accepted image file is selected.
2. At 55%, emit POST /tryon only after the session event has fired.
3. At 58%, emit status-poll start only after the try-on event has fired.

Events are logged to the browser console and surfaced in a small development event panel. They do not call the backend or Clothsy. The photo input only validates the selected file type and filename; no image bytes are uploaded or persisted in Phase 1.

## Accessibility and performance

- A prefers-reduced-motion user receives a static four-act layout by default and can explicitly opt into the 3D experience.
- The WebGL experience is lazy-loaded; the 3D runtime is split into vendor chunks.
- Mobile rendering caps device pixel ratio and disables antialiasing to reduce GPU load.
- Suspense and scene-initialization fallbacks cover lazy loading and WebGL setup.
- Scroll events are guarded by persistent one-shot refs to avoid duplicate placeholder requests.

## Verification

- Frontend TypeScript production build: pass.
- Frontend ESLint: pass.
- Backend Ruff: pass.
- Backend pytest: 1 passed.
- Edge headless smoke test: desktop 3D scene and reduced-motion layout render.
- Real API calls, upload transport, backend orchestration, and fit scoring are intentionally deferred to later phases.
