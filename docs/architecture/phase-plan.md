# Phase Plan

## Phase 0 - Foundation
Monorepo scaffold, lint/test tooling, health endpoint, placeholder R3F scene, CI, environment templates.
**Status:** Complete.

## Phase 1 - 3D Shell
- Four-act scroll narrative using Drei ScrollControls and useScroll.
- Camera choreography across the problem, search, solution, and user acts.
- Scene blockout: floating garment, fractured elements, runway, and digital form.
- Scroll-threshold placeholder events: 25% POST /session, 55% POST /tryon, 58% status polling.
- One-shot trigger guards and session prerequisite checks.
- Suspense loading fallback and lazy-loaded 3D bundle.
- prefers-reduced-motion static mode with opt-in 3D experience.
- Responsive composition and mobile device-pixel-ratio cap.
- **Deliverable:** Scrollable 3D story with placeholder API events logged to the console.
**Status:** Complete. Browser smoke-tested in desktop and reduced-motion modes; frontend build and lint pass.

## Phase 2 - Backend Orchestration
Versioned API, Clothsy adapter, mock provider, session and job persistence, bounded polling/retries.

## Phase 3 - Fit Intelligence
Validate measurement-estimation approach and size-chart data. Implement explainable estimates with uncertainty; do not present unvalidated measurements as facts.

## Phase 4 - Polish and Demo
Materialization shader, comparison UI, performance/accessibility audit, demo recording, submission content.

## Phase 5 - Release Readiness
Cold-start and failure-path tests, mobile verification, secret scan, dependency audit, production smoke tests.
