import { expect, test } from "@playwright/test";
import { mockGarments, openExperience } from "./helpers";

test("390px layout has no horizontal overflow and 44px button targets", async ({ page }) => {
  await mockGarments(page);
  await openExperience(page);
  await page.evaluate(() => document.fonts.ready);

  const dimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.viewportWidth);

  const controls = await page.locator("button:visible, .upload-button:visible").all();
  expect(controls.length).toBeGreaterThan(0);
  const undersized: string[] = [];
  for (const control of controls) {
    const box = await control.boundingBox();
    const label = await control.getAttribute("aria-label") ?? (await control.textContent())?.trim() ?? "unnamed control";
    if (!box || box.height < 44) undersized.push(`${label}: ${box?.height ?? "not visible"}px`);
  }
  expect(undersized).toEqual([]);

  await page.getByRole("button", { name: "ENTER THE STUDIO", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Digital Fitting Room index", exact: true });
  await expect(dialog).toBeVisible();
  const menuDimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  }));
  expect(menuDimensions.scrollWidth).toBeLessThanOrEqual(menuDimensions.viewportWidth);

  const closeButton = dialog.getByRole("button", { name: "Close index menu", exact: true });
  const closeBox = await closeButton.boundingBox();
  expect(closeBox?.height).toBeGreaterThanOrEqual(44);
  await closeButton.click();
  await expect(dialog).toHaveCount(0, { timeout: 5000 });
});
