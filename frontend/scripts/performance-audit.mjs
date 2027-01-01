/* global performance, requestAnimationFrame, window, document, URL, innerWidth, innerHeight */
import { log } from 'node:console';
import process from 'node:process';

import { chromium } from "@playwright/test";

const target = process.argv[2] ?? process.env.DFR_PERF_URL ?? "http://127.0.0.1:5173";
const browser = await chromium.launch({
  headless: true,
  args: ["--enable-webgl", "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.message));
try {
  const response = await page.goto(target, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator(".monument-loader").waitFor({ state: "detached", timeout: 15000 }).catch(() => undefined);
  await page.waitForTimeout(1000);
  const idle = await page.evaluate(async () => {
    const frames = [];
    let previous = performance.now();
    const start = previous;
    await new Promise((resolve) => {
      const tick = (now) => {
        frames.push(now - previous);
        previous = now;
        if (now - start < 5000) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    const intervals = frames.slice(1).sort((a, b) => a - b);
    return { samples: frames.length, fps: Number((1000 / (intervals.reduce((a, b) => a + b, 0) / Math.max(intervals.length, 1))).toFixed(1)), p95FrameMs: Number((intervals[Math.floor(intervals.length * 0.95)] ?? 0).toFixed(2)) };
  });
  const scroll = await page.evaluate(async () => {
    const frames = [];
    let previous = performance.now();
    const start = previous;
    let y = 0;
    await new Promise((resolve) => {
      const tick = (now) => {
        frames.push(now - previous);
        previous = now;
        y += 5;
        window.scrollTo(0, y);
        if (now - start < 5000) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    const intervals = frames.slice(1).sort((a, b) => a - b);
    return { samples: frames.length, fps: Number((1000 / (intervals.reduce((a, b) => a + b, 0) / Math.max(intervals.length, 1))).toFixed(1)), p95FrameMs: Number((intervals[Math.floor(intervals.length * 0.95)] ?? 0).toFixed(2)) };
  });
  const metrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const resources = performance.getEntriesByType("resource");
    const gl = document.querySelector("canvas")?.getContext("webgl2") ?? document.querySelector("canvas")?.getContext("webgl");
    const debug = gl?.getExtension("WEBGL_debug_renderer_info");
    const relevant = resources.filter((entry) => /\.(glb|js|css)(\?|$)/i.test(entry.name));
    const totalTransfer = relevant.reduce((sum, entry) => sum + (entry.transferSize || 0), 0);
    const glb = relevant.filter((entry) => /\.glb(\?|$)/i.test(entry.name));
    return {
      navigation: { domContentLoadedMs: Math.round(nav?.domContentLoadedEventEnd ?? 0), loadEventMs: Math.round(nav?.loadEventEnd ?? 0), responseMs: Math.round(nav?.responseEnd ?? 0) },
      resources: { count: relevant.length, transferBytes: totalTransfer, glb: glb.map((entry) => ({ path: new URL(entry.name).pathname, transferBytes: entry.transferSize, durationMs: Math.round(entry.duration) })) },
      canvases: document.querySelectorAll("canvas").length,
      webglRenderer: debug && gl ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "unavailable",
      viewport: { width: innerWidth, height: innerHeight },
    };
  });
  log(JSON.stringify({ target, httpStatus: response?.status() ?? null, ...metrics, idleAnimation: idle, scriptedScroll: scroll, pageErrors }, null, 2));
  if (!response?.ok() || pageErrors.length) process.exitCode = 1;
} finally {
  await browser.close();
}


