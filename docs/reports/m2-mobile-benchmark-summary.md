# M2 browser benchmark results

Generated: 2027-01-01T10:42:09.882Z

Target: `http://127.0.0.1:5174`

Chromium/SwiftShader browser-emulation benchmark. These are repeatable comparative smoke measurements, not physical-device GPU or thermal results.

| Profile | Runs | HTTP | Overflow | Page errors | Median DCL (ms) | Median GLB transfer (bytes) | Median p95 frame interval (ms) |
|---|---:|---|---:|---:|---:|---:|---:|
| compact-mobile | 3 | 200 | 0 | 0 | 591 | 962484 | 83.4 |
| standard-mobile | 3 | 200 | 0 | 0 | 598 | 962484 | 83.4 |
| large-mobile | 3 | 200 | 0 | 0 | 628 | 962484 | 150 |
| mobile-landscape | 3 | 200 | 0 | 0 | 707 | 962484 | 133.4 |
| desktop | 3 | 200 | 0 | 0 | 884 | 962484 | 583.2 |

Full per-run data: [m2-mobile-benchmark.json](./m2-mobile-benchmark.json).
