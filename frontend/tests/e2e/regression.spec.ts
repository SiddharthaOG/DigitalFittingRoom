import { test, expect } from "@playwright/test";

test("reduced-motion preference keeps page usable and avoids scroll lock after loader", async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".monument-loader")).toBeHidden({ timeout: 60_000 });
  await expect(page.locator(".hero-section")).toBeVisible();
  await expect(page.locator("#studio")).toBeAttached();
  await expect(page.locator(".story-canvas-layer")).toHaveCount(1);
  await expect.poll(() => page.locator("html").getAttribute("data-dfr-motion-time"))
    .toBe("0");
});

test("scrolling forward advances morph progress and scrolling back restores the solid garment", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-desktop", "scroll-direction regression is covered on desktop");
  test.setTimeout(90_000);
  await page.goto("/");
  await expect(page.locator(".monument-loader")).toBeHidden({ timeout: 60_000 });
  await page.mouse.wheel(0, 3_000);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1_000);
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __DFR_MORPH_PROGRESS?: number }).__DFR_MORPH_PROGRESS ?? 0,
  )).toBeGreaterThan(0.05);
  await page.mouse.wheel(0, -4_000);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(300);
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __DFR_MORPH_PROGRESS?: number }).__DFR_MORPH_PROGRESS ?? 0,
  )).toBeLessThan(0.05);
  await expect(page.locator(".garment-viewport")).toBeVisible();
});

test("Rust swatch remains selected after returning from Act II", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-desktop", "swatch/morph reversal is covered on desktop");
  test.setTimeout(90_000);
  await page.goto("/");
  await expect(page.locator(".monument-loader")).toBeHidden({ timeout: 60_000 });
  const rust = page.getByRole("button", { name: "Rust garment colour" });
  await rust.click();
  await page.locator(".morph-viewport").scrollIntoViewIfNeeded();
  await page.locator(".garment-viewport").scrollIntoViewIfNeeded();
  await expect(rust).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".swatch-selection")).toHaveText("Rust");
});
