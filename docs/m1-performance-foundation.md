# M1 — Performance foundation

## Findings

- The two active GLB assets are already encoded with `EXT_meshopt_compression` and declare it as required. The garment model is 878,796 bytes on disk; the body sampling model is 83,088 bytes. Re-running compression without evidence of a better result would add churn, not meaningful performance.
- The browser baseline from 2027-01-01 measured `/models/garment.glb` at 823,399 transferred bytes. The body model is approximately 65.6 KB transferred. The garment is the dominant 3D asset, but the existing compressed payload is already under 0.9 MB.
- The active page loads the `garment.glb` and `body.glb` models, with both HTML fetch preloads and Drei `useGLTF.preload` calls aligned to those URLs. The separate `tshirt-hanger.glb` and `human-body.glb` files are byte-identical aliases referenced only by legacy scene components; they are not part of the active `App` render tree. They are retained for now rather than deleted as part of a performance-only change.
- The existing performance baseline is a single-run browser sample, not a p50/p95 benchmark. Its mobile figures are viewport emulation on desktop hardware, not physical-device measurements.
- The active morph renderer now uses a 40,000-point surface sample on narrow/coarse-pointer devices instead of 50,000 (20% fewer particles), while desktop retains the original 50,000-point quality. The contact-shadow target is 256 px on the mobile tier instead of 512 px, reducing the shadow target resolution by 75%. The mobile tier follows the existing bounded-yaw media-query decision, so it does not depend on user-agent sniffing.

## Guardrails added

`npm run perf:assets` validates every GLB header, confirms Meshopt compression is declared, and enforces per-model size budgets. Current budgets are 900,000 bytes for garment assets and 100,000 bytes for body assets.

`npm run perf:audit -- <url>` runs a repeatable browser audit against a running frontend URL. It reports navigation timing, GLB/JS/CSS transfer sizes and durations, canvas count, WebGL renderer, idle and scripted-scroll RAF cadence, p95 frame interval, HTTP status, and uncaught page errors. The default browser launch uses Playwright Chromium with SwiftShader; treat those frame-rate figures as a deterministic smoke measurement, not a hardware performance score. For hardware comparisons, run against the same browser/device/GPU configuration each time.

Example:

```powershell
npm run dev -- --host 127.0.0.1 --port 5173
# In another terminal:
npm run perf:audit -- http://127.0.0.1:5173
npm run perf:assets
```

## Scope and limitations

The browser audit was smoke-tested against the local Vite server: HTTP 200, two canvases, both GLB resources loaded, and zero uncaught page errors. That run used SwiftShader and produced very low RAF cadence, so its frame-rate values are deliberately not treated as hardware performance results. The asset budget check passed for all four checked-in GLBs.

This milestone does not claim physical-mobile validation. A real mid-range Android device is still required before accepting mobile GPU, thermal, memory, and interaction performance. It also does not change the existing model geometry or visual material settings: the current GLBs are already Meshopt-compressed, and no measured evidence justified a lossy reduction in mesh or texture quality.
