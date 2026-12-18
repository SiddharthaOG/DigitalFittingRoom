import { expect, test, type Page } from "@playwright/test";
import { mockGarments } from "./helpers";

type LoaderAudit = {
  counterValues: string[];
  clipPaths: string[];
  observer: MutationObserver;
};

declare global {
  interface Window {
    __loaderAudit?: LoaderAudit;
    __loaderWatchdogTiming?: { mountedAt: number | null; removedAt: number | null };
  }
}

async function auditLoader(page: Page) {
  await page.addInitScript(() => {
    const audit: LoaderAudit = {
      counterValues: [],
      clipPaths: [],
      observer: new MutationObserver(() => record()),
    };

    const record = () => {
      const counter = document.querySelector(".monument-loader__counter")?.textContent;
      if (counter && audit.counterValues.at(-1) !== counter) audit.counterValues.push(counter);
      const clipPath = document.querySelector<HTMLElement>(".monument-loader")?.style.clipPath;
      if (clipPath && audit.clipPaths.at(-1) !== clipPath) audit.clipPaths.push(clipPath);
    };

    audit.observer.observe(document, {
      attributes: true,
      attributeFilter: ["style"],
      characterData: true,
      childList: true,
      subtree: true,
    });
    window.__loaderAudit = audit;
    record();
  });
}

async function finishLoaderAudit(page: Page) {
  return page.evaluate(() => {
    const audit = window.__loaderAudit;
    audit?.observer.disconnect();
    return {
      counterValues: audit?.counterValues ?? [],
      clipPaths: audit?.clipPaths ?? [],
    };
  });
}

test("loader reaches 100, exits through its wave, and unlocks the page", async ({ page }) => {
  await mockGarments(page);
  await auditLoader(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const loader = page.getByRole("status", { name: /^Preparing the experience: \d{1,3}%$/ });
  await expect(loader).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/is-loading/);
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
  await expect(loader).toHaveCount(0, { timeout: 10000 });
  await expect(page.locator("main.site-shell")).toHaveJSProperty("inert", false);
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("top");
  await expect(page.locator("html")).not.toHaveClass(/is-loading/);
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  await expect(page.getByRole("button", { name: "ENTER THE STUDIO", exact: true })).toBeVisible();
  await expect(page.locator("#studio")).toBeVisible();

  const audit = await finishLoaderAudit(page);
  expect(audit.counterValues[0]).toBe("00");
  expect(audit.counterValues).toContain("100");
  expect(new Set(audit.clipPaths).size).toBeGreaterThan(1);

  await page.evaluate(() => window.scrollTo(0, 200));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test("reduced motion uses a minimal loader exit and keeps the page reachable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockGarments(page);
  await auditLoader(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const loader = page.locator(".monument-loader");
  await expect(loader).toBeVisible();
  await expect(loader).toHaveCount(0, { timeout: 6000 });
  await expect(page.locator("main.site-shell")).toHaveJSProperty("inert", false);
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("top");
  await expect(page.locator("html")).not.toHaveClass(/is-loading/);
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  await expect(page.getByRole("button", { name: "ENTER THE STUDIO", exact: true })).toBeVisible();
  await expect(page.locator("#studio")).toBeVisible();

  const audit = await finishLoaderAudit(page);
  expect(audit.counterValues[0]).toBe("00");
  expect(audit.counterValues).toContain("100");
  expect(new Set(audit.clipPaths).size).toBeLessThanOrEqual(1);
});


test("a stalled model download cannot keep the loader or page inert", async ({ page }) => {
  await page.addInitScript(() => {
    const timing = { mountedAt: null as number | null, removedAt: null as number | null };
    window.__loaderWatchdogTiming = timing;
    const record = () => {
      const mounted = Boolean(document.querySelector(".monument-loader"));
      if (mounted && timing.mountedAt === null) timing.mountedAt = performance.now();
      if (!mounted && timing.mountedAt !== null && timing.removedAt === null) timing.removedAt = performance.now();
    };
    new MutationObserver(record).observe(document, { childList: true, subtree: true });
    record();
  });
  await mockGarments(page);
  await page.route("**/models/**", async () => new Promise<void>(() => undefined));
  await page.goto("/", { waitUntil: "domcontentloaded" });

  // The watchdog starts when the loader mounts; page/module bootstrap happens before that.
  await expect(page.locator("main.site-shell")).toHaveJSProperty("inert", false, { timeout: 15000 });
  await expect(page.locator(".monument-loader")).toHaveCount(0, { timeout: 2000 });
  const timing = await page.evaluate(() => window.__loaderWatchdogTiming);
  expect(timing?.mountedAt).not.toBeNull();
  expect(timing?.removedAt).not.toBeNull();
  expect((timing?.removedAt ?? 0) - (timing?.mountedAt ?? 0)).toBeLessThan(9_500);
  await expect(page.getByRole("button", { name: "ENTER THE STUDIO", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("top");
});
