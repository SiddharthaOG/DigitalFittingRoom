/* global performance, requestAnimationFrame, document, innerWidth, innerHeight, devicePixelRatio, URL, console */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { chromium } from "@playwright/test";

const target = process.argv[2] ?? process.env.DFR_PERF_URL ?? "http://127.0.0.1:5173";
const rounds = Math.max(1, Number(process.env.DFR_BENCH_ROUNDS ?? 3));
const profiles = [
  { name: "compact-mobile", width: 360, height: 800, mobile: true, dpr: 2 },
  { name: "standard-mobile", width: 390, height: 844, mobile: true, dpr: 2 },
  { name: "large-mobile", width: 412, height: 915, mobile: true, dpr: 2.625 },
  { name: "mobile-landscape", width: 844, height: 390, mobile: true, dpr: 2 },
  { name: "desktop", width: 1440, height: 900, mobile: false, dpr: 1 },
];
const browser = await chromium.launch({ headless: true, args: ["--enable-webgl", "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const percentile = (values, p) => values.length ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] : null;
try {
  for (const profile of profiles) {
    for (let round = 1; round <= rounds; round += 1) {
      const context = await browser.newContext({ viewport: { width: profile.width, height: profile.height }, deviceScaleFactor: profile.dpr, isMobile: profile.mobile, hasTouch: profile.mobile });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const response = await page.goto(target, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.locator(".monument-loader").waitFor({ state: "detached", timeout: 20000 }).catch(() => undefined);
      await page.waitForTimeout(700);
      const sample = await page.evaluate(async () => {
        const quantile = (values, p) => values.length ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] : null;
        const frames = [];
        let previous = performance.now();
        const started = previous;
        await new Promise((resolve) => {
          const tick = (now) => {
            frames.push(now - previous);
            previous = now;
            if (now - started < 2500) requestAnimationFrame(tick);
            else resolve();
          };
          requestAnimationFrame(tick);
        });
        const nav = performance.getEntriesByType("navigation")[0];
        const resources = performance.getEntriesByType("resource");
        const glb = resources.filter((entry) => /\.glb(\?|$)/i.test(entry.name));
        const longTasks = performance.getEntriesByType("longtask");
        const canvas = document.querySelector("canvas");
        const gl = canvas?.getContext("webgl2") ?? canvas?.getContext("webgl");
        const debug = gl?.getExtension("WEBGL_debug_renderer_info");
        return {
          viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, scrollWidth: document.documentElement.scrollWidth },
          navigation: { responseMs: Math.round(nav?.responseEnd ?? 0), domContentLoadedMs: Math.round(nav?.domContentLoadedEventEnd ?? 0), loadMs: Math.round(nav?.loadEventEnd ?? 0) },
          glb: glb.map((entry) => ({ path: new URL(entry.name).pathname, transferBytes: entry.transferSize, durationMs: Math.round(entry.duration) })),
          totalGlbTransferBytes: glb.reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
          frameIntervalsMs: { samples: frames.length, median: Number((quantile(frames, .5) ?? 0).toFixed(2)), p95: Number((quantile(frames, .95) ?? 0).toFixed(2)), max: Number((Math.max(...frames) || 0).toFixed(2)) },
          longTasks: { count: longTasks.length, totalDurationMs: Number(longTasks.reduce((sum, entry) => sum + entry.duration, 0).toFixed(1)) },
          canvasCount: document.querySelectorAll("canvas").length,
          webglRenderer: debug && gl ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "unavailable",
        };
      });
      results.push({ profile: profile.name, round, httpStatus: response?.status() ?? null, pageErrors: errors, ...sample });
      await context.close();
    }
  }
} finally {
  await browser.close();
}
const summary = profiles.map((profile) => {
  const rows = results.filter((row) => row.profile === profile.name);
  const median = (key) => percentile(rows.map((row) => key.split(".").reduce((value, part) => value?.[part], row)).filter(Number.isFinite), .5);
  const p95Frame = percentile(rows.map((row) => row.frameIntervalsMs.p95).filter(Number.isFinite), .5);
  return { profile: profile.name, runs: rows.length, httpStatuses: [...new Set(rows.map((row) => row.httpStatus))], viewportOverflowRuns: rows.filter((row) => row.viewport.scrollWidth > row.viewport.width).length, pageErrorRuns: rows.filter((row) => row.pageErrors.length).length, medianResponseMs: median("navigation.responseMs"), medianDomContentLoadedMs: median("navigation.domContentLoadedMs"), medianGlbTransferBytes: median("totalGlbTransferBytes"), medianFrameP95Ms: p95Frame, medianLongTaskCount: median("longTasks.count"), renderers: [...new Set(rows.map((row) => row.webglRenderer))] };
});
const report = { generatedAt: new Date().toISOString(), target, rounds, note: "Chromium/SwiftShader browser-emulation benchmark. These are repeatable comparative smoke measurements, not physical-device GPU or thermal results.", summary, runs: results };
const outDir = path.resolve("../docs/reports");
await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, "m2-mobile-benchmark.json"), `${JSON.stringify(report, null, 2)}\n`);
const table = ["| Profile | Runs | HTTP | Overflow | Page errors | Median DCL (ms) | Median GLB transfer (bytes) | Median p95 frame interval (ms) |", "|---|---:|---|---:|---:|---:|---:|---:|", ...summary.map((row) => `| ${row.profile} | ${row.runs} | ${row.httpStatuses.join(", ")} | ${row.viewportOverflowRuns} | ${row.pageErrorRuns} | ${row.medianDomContentLoadedMs ?? "n/a"} | ${row.medianGlbTransferBytes ?? "n/a"} | ${row.medianFrameP95Ms ?? "n/a"} |`)];
await writeFile(path.join(outDir, "m2-mobile-benchmark-summary.md"), `# M2 browser benchmark results\n\nGenerated: ${report.generatedAt}\n\nTarget: \`${target}\`\n\n${report.note}\n\n${table.join("\n")}\n\nFull per-run data: [m2-mobile-benchmark.json](./m2-mobile-benchmark.json).\n`);
console.log(JSON.stringify({ generatedAt: report.generatedAt, rounds, summary, reportFiles: ["docs/reports/m2-mobile-benchmark-summary.md", "docs/reports/m2-mobile-benchmark.json"] }, null, 2));
