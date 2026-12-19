import { mkdir } from "node:fs/promises";
import { test, expect } from "@playwright/test";

test("editorial experience renders all story acts without browser errors", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto("/");
  const screenshots = testInfo.project.name.includes("mobile")
    ? "test-results/screenshots/mobile"
    : "test-results/screenshots/desktop";
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: `${screenshots}/01-loader.png`, fullPage: false });
  await expect(page.locator(".monument-loader")).toBeHidden({ timeout: 60_000 });

  // Verify the single persistent scene host. Headless CI may not expose a WebGL context/canvas.
  await expect(page.locator(".story-canvas-layer")).toHaveCount(1);

  await expect(page.locator(".hero-section")).toBeVisible();
  await page.screenshot({ path: `${screenshots}/02-act-i-garment.png`, fullPage: false });

  await page.locator("#approach").scrollIntoViewIfNeeded();
  await expect(page.locator("#approach")).toBeVisible();
  await page.screenshot({ path: `${screenshots}/03-act-ii-burgundy-frame.png`, fullPage: false });

  await page.locator("#studio").scrollIntoViewIfNeeded();
  await expect(page.locator("#studio")).toBeVisible();
  await page.screenshot({ path: `${screenshots}/04-act-iii-fitting-space.png`, fullPage: false });

  await page.locator(".closing-section").scrollIntoViewIfNeeded();
  await expect(page.locator(".closing-section")).toBeVisible();
  await page.screenshot({ path: `${screenshots}/05-closing-footer.png`, fullPage: false });

  expect(errors, "uncaught page and console errors").toEqual([]);
});
