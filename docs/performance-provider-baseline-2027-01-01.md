# DigitalFittingRoom — Performance & Provider Baseline

**Audit date:** 2027-01-01  
**Production frontend:** https://digital-fitting-room.vercel.app/  
**Production API:** https://digital-fitting-room-api.onrender.com  
**Scope:** read-only production inspection and browser measurements; no production settings changed and no new live try-on was submitted.

## Provider lifecycle investigation

Render application logs establish this sequence for the successful provider-backed job:

| Time (UTC) | Event | Result |
| --- | --- | --- |
| 13:50:49 | Person image upload to Clothsy | HTTP 201 |
| 13:50:50–13:51:08 | Four custom-garment upload attempts | HTTP 415 |
| 13:51:46 | Custom garment upload to Clothsy | HTTP 201 |
| 13:51:47 | Try-on creation at Clothsy | HTTP 202 Accepted |
| 13:51:50 | First Clothsy status GET | HTTP 200 |
| 13:51:51 | API persistence of that status | HTTP 500 |
| 2027-01-01 06:44:51 | Later Clothsy status GET | HTTP 200; completed state persisted |

The 415 response is emitted by the current upload validator when the decoded file is not JPEG or PNG. The logs do not preserve the rejected file bytes or filename, so the precise format of those four failed uploads is not recoverable. A later upload succeeded.

The 500 was an asyncpg AmbiguousParameterError (text versus character varying) in the status-update query. This was fixed by production PR #52. The first GET had already received a successful provider response; the database update failed after that response.

The deployed browser client cleared its polling timers on any status GET error. It did not retry this 500, and no subsequent provider GET appears until the manual check on January 1. That manual check observed completed, and the Clothsy-hosted result returned HTTP 200.

The job's end_to_end_ms = 60,784,961 is therefore job creation to the first successful API status observation—not provider rendering time. Provider submission took 1,197 ms; the successful final status request took 1,081 ms. Actual provider completion time is unknown.

The review branch adds bounded exponential retry for transient GET failures (network errors, 408, 429, and 5xx), within the existing three-minute overall polling deadline. It never resubmits the try-on POST. A focused browser regression test forces one GET 500, then a completed response, and verifies there is still exactly one POST.

## Production browser baseline

Measured against the live production site in Microsoft Edge with a normal headed browser and hardware WebGL. Renderer reported ANGLE (Intel Graphics, Direct3D11).

| Measurement | Desktop | Mobile viewport emulation |
| --- | ---: | ---: |
| Viewport | 1440 × 900 | 390 × 844 |
| Navigation DOMContentLoaded | 822 ms | 835 ms |
| Navigation load event | 822 ms | 837 ms |
| RAF cadence, idle (6 s) | 60 FPS | 60 FPS |
| RAF cadence, scripted scroll (about 6 s) | 56.6 FPS | 60 FPS |
| Page errors | 0 | 0 |
| WebGL canvases | 2 | 2 |

These are single-run requestAnimationFrame cadence samples, not GPU frame-time traces or a p50/p95. Mobile is a 390 × 844 viewport emulated on the same Intel desktop GPU, not a physical phone benchmark.

### Largest transferred resources

| Resource | Transfer size |
| --- | ---: |
| /models/garment.glb | 823,399 bytes |
| Three.js bundle | 185,796 bytes |
| Drei bundle | 97,760 bytes |
| Main application bundle | 92,085 bytes |
| React Three Fiber bundle | 63,815 bytes |
| Body GLB | 65,582 bytes |
| CSS | 15,599 bytes |

The measured resource transfer total was approximately 1.36 MB. The garment GLB is the largest individual asset and the clearest initial optimization target if real-device testing reveals a load or memory bottleneck.

### Review-branch build

The local review branch production build passed (630 modules). Its reported bundle sizes include Three.js at 704.29 kB raw / 181.50 kB gzip, Drei at 306.46 kB raw / 94.79 kB gzip, and the app entry at 258.02 kB raw / 90.39 kB gzip. These are build output sizes, not browser transfer sizes.

The branch-preview browser run measured 684 ms desktop / 428 ms mobile-emulated DOMContentLoaded, 56.5 / 60 FPS idle, and 60 / 60 FPS during scripted scroll, with zero page errors. It was served from localhost and is not directly comparable to production network load timings. Both production and branch-preview tests used the same Intel desktop GPU; mobile remained viewport emulation.

## Render observability limits

The Render service is on the Free plan in Singapore. The metrics API returned no CPU samples and no HTTP request-count samples for the queried window; memory samples were sparse and historic. There is not enough platform telemetry to report backend CPU, HTTP latency percentiles, or capacity headroom from this audit.

## What this baseline does and does not prove

- The production page loads successfully and maintained near-60-Hz RAF cadence on this desktop GPU during this short run.
- The mobile layout benchmark is emulated, not a substitute for a physical mid-range Android device.
- One provider-backed job proves that the configured Clothsy path accepted image uploads, accepted a try-on request, returned a status response, and eventually returned a completed result.
- One job does not establish provider turnaround time, reliability, or p50/p95 latency.
- No new live provider job or credit-consuming request was submitted during this audit.
