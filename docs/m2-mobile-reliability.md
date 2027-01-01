# M2 — Expanded mobile benchmark and device-validation protocol

## Scope

M2 expands the single-run M1 browser smoke audit into a repeatable viewport benchmark and a documented device-validation pass. It does not alter the React Three Fiber scene graph, asset loading strategy, API contracts, or application navigation architecture. Mobile layout and interaction fixes remain M3 scope.

## Benchmark method

Run `npm run dev -- --host 127.0.0.1 --port 5173` in one terminal, then run `npm run perf:benchmark` in another. Set `DFR_BENCH_ROUNDS` to change the default three rounds. The runner records per-run navigation timings, active GLB transfer sizes and durations, canvas/WebGL renderer, viewport dimensions and overflow, JavaScript page errors, long tasks, and RAF frame-interval median/p95/max.

The profile matrix covers compact portrait (360x800), standard portrait (390x844), large portrait (412x915), landscape (844x390), and desktop reference (1440x900). Mobile profiles enable Chromium mobile/touch emulation and representative device-pixel ratios. Results are emitted to `docs/reports/m2-mobile-benchmark-summary.md` and `docs/reports/m2-mobile-benchmark.json`.

These browser figures are comparative smoke measurements only. Playwright Chromium uses SwiftShader in this repository's test configuration; it is not a physical Android GPU, thermal, battery, or memory benchmark. Compare runs only when browser version, host, renderer, network, and build are held constant.

## Automated mobile coverage

`tests/e2e/mobile.spec.ts` now additionally checks a compact-to-large portrait matrix, a landscape transition, resize back to portrait, horizontal overflow, fixed navigation bounds, canvas dimensions, and mobile colour-swatch hit areas and touch selection. Existing coverage remains for navigation anchors/back navigation, process-card layout, menu dismissal, scroll stability, and bounded garment yaw.

## Android manual validation (DevTools device emulation)

Physical Android access is not available for this pass. Use Chrome DevTools' device toolbar as an explicitly labelled emulation pass:

1. Open the deployed or local production-like build in Chrome; open DevTools and enable the device toolbar.
2. Select a representative Android handset profile (for example Pixel 7/8), use responsive mode at 360x800, 390x844, and 412x915, then rotate to landscape.
3. Reload at each profile. Verify the loader completes, no horizontal page scroll appears, the navbar/menu opens and closes, menu links and browser back work, and the 3D canvas remains sized to the viewport.
4. Scroll Act I in both directions; verify the garment remains visible and does not jump or clip. Change garment colours using touch emulation. Verify swatches are comfortably tappable and the selected colour label updates.
5. Open the fitting area, test file-picker affordance (the OS picker itself cannot be meaningfully validated in desktop emulation), and exercise available controls without submitting real personal images.
6. In DevTools Performance, record a 20–30 second scroll/idle trace. In Network, disable cache and inspect GLB transfer sizes and failures. Record browser version, selected device profile, viewport, DPR, network throttle, console errors, and any visible regressions.
7. Repeat with reduced-motion emulation enabled. Confirm the page remains usable and motion is reduced.

A DevTools profile is not a physical-device result. Before M2 can be described as physical-device verified, repeat the same checklist on a real Android handset using Chrome and record the model, Android version, Chrome version, and observed results. M2's report must keep this limitation visible rather than implying that emulation equals hardware testing.

## Architecture and change rationale

The benchmark is an external Playwright script rather than instrumentation in the application runtime. This keeps measurement code out of the shipped bundle and avoids coupling rendering components to benchmark state. The viewport tests reuse the existing mobile E2E project and app fixtures, so they exercise the real React tree without adding test-only production branches. No model geometry, API endpoint, state ownership, or visual styling is changed in M2.

## Results

The measured run results are maintained in `docs/reports/m2-mobile-benchmark-summary.md` and the full per-run JSON alongside it. Automated E2E and lint/build outcomes are added here after the complete verification pass.

## Benchmark results (three rounds per profile)

The 2027-01-01 local Chromium/SwiftShader run completed 15 profile runs: three rounds each for compact mobile, standard mobile, large mobile, mobile landscape, and desktop. All 15 returned HTTP 200, all 15 reported zero horizontal overflow, all 15 reported zero uncaught page errors, and no profile recorded a long task in the captured window. The active GLB transfer total was 962,484 bytes per run.

| Profile | Median DOMContentLoaded | Median p95 frame interval | Runs with overflow | Runs with page errors |
|---|---:|---:|---:|---:|
| Compact mobile 360x800 | 591 ms | 83.4 ms | 0/3 | 0/3 |
| Standard mobile 390x844 | 598 ms | 83.4 ms | 0/3 | 0/3 |
| Large mobile 412x915 | 628 ms | 150.0 ms | 0/3 | 0/3 |
| Mobile landscape 844x390 | 707 ms | 133.4 ms | 0/3 | 0/3 |
| Desktop 1440x900 | 884 ms | 583.2 ms | 0/3 | 0/3 |

These frame intervals are SwiftShader measurements and are not representative of a handset GPU. They are retained as a baseline for repeatable comparisons on the same test host. The benchmark JSON records all 15 raw runs, including the renderer identity and resource timings.

## Automated verification

- Mobile E2E: 6/6 passed, including the added viewport/orientation matrix and colour-swatch selection check.
- The mobile project now enables Playwright mobile viewport, touch capability, and a 2x device-pixel ratio. This makes the mobile project exercise a touch-capable browser context rather than only a narrow desktop viewport.
- Lint and production TypeScript/Vite build passed. The full 48-test local E2E run was attempted but stalled after 38 tests; it was stopped and is not reported as passing. GitHub Actions on the PR is the authoritative full-suite gate.

## Device validation status

No physical Android handset was connected or available to this automated run. The mobile E2E and benchmark use Chromium's mobile/touch emulation, not Android Chrome running on real hardware. The DevTools manual checklist above is the handoff for the permitted device-toolbar review. Consequently, this report does not claim physical-device validation; that remains an explicit limitation until the checklist is run against an actual handset.

The full 48-test local E2E run was attempted after the focused mobile suite. It advanced through 38 tests but then stopped making progress in the local runner, so it was terminated rather than reported as a pass. The six-test mobile suite is independently green. The complete suite is delegated to the PR's GitHub Actions checks; merge remains blocked until those checks finish successfully.
