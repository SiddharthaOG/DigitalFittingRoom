import { test, expect } from "@playwright/test";

test("desktop loader reaches 100, exits and releases native scrolling", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-desktop", "mobile loader is covered by the visual/mobile smoke test");
  test.setTimeout(90_000);
  await page.goto("/");
  await expect(page.locator(".monument-loader__counter")).toHaveText("100", { timeout: 60_000 });
  await expect(page.locator(".monument-loader")).toBeHidden({ timeout: 60_000 });
  await expect(page.locator("html")).not.toHaveClass(/is-loading/);
  await page.evaluate(() => window.scrollTo({ top: 700, behavior: "instant" }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test("swatch selection propagates the shared target color to solid and particle scene paths", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".monument-loader")).toBeHidden({ timeout: 60_000 });
  const rust = page.getByRole("button", { name: "Rust garment colour" });
  await rust.click();
  await expect(rust).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".swatch-selection")).toHaveText("Rust");
  await expect.poll(() => page.locator("html").getAttribute("data-dfr-solid-garment-color"))
    .toBe("9b3a31");
  await expect.poll(() => page.locator("html").getAttribute("data-dfr-particle-color"))
    .toBe("9b3a31");
});

test("custom cursor follows pointer on fine-pointer devices and navbar remains fixed", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.locator(".monument-loader")).toBeHidden({ timeout: 60_000 });
  const nav = page.locator(".site-nav");
  await expect(nav).toHaveCSS("position", "fixed");
  if (testInfo.project.name === "chromium-desktop") {
    const cursor = page.locator(".custom-cursor");
    const before = await cursor.evaluate(el => getComputedStyle(el).transform);
    await page.mouse.move(420, 310);
    await expect.poll(() => cursor.evaluate(el => getComputedStyle(el).transform))
      .not.toBe(before);
    await page.evaluate(() => window.scrollTo({ top: 700, behavior: "instant" }));
    await expect.poll(() => nav.evaluate(el => Math.round(el.getBoundingClientRect().top)))
      .toBe(0);
  }
});

test("no horizontal overflow at the 390x844 mobile viewport", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-mobile", "covered by the mobile Chromium project");
  await page.goto("/");
  await expect(page.locator(".monument-loader")).toBeHidden({ timeout: 60_000 });
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});
