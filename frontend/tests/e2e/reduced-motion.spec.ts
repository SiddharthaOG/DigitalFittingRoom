import { expect, test } from "@playwright/test";
import { mockGarments, openExperience } from "./helpers";

test("reduced motion disables ambient motion and simplifies the morph presentation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockGarments(page);
  await openExperience(page);

  expect(await page.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  await expect(page.locator(".split-line")).toHaveCount(0);
  await expect(page.locator(".marquee-track")).toHaveCSS("transform", "none");
  await expect(page.locator(".custom-cursor")).toHaveCSS("display", "none");
  await expect(page.locator(".story-canvas-layer")).toHaveCSS("opacity", "1");
  await expect(page.locator(".story-canvas")).toHaveCSS("pointer-events", "none");
  await expect(page.locator(".story-canvas canvas").first()).toBeVisible();

  const scanLine = page.locator(".scan-line");
  if (await scanLine.count()) await expect(scanLine.first()).toHaveCSS("animation-name", "none");
});
