import { expect, test } from "@playwright/test";
import { openExperience } from "./helpers";

test("selected garment colour persists after travelling through Act II and back", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "swatch persistence is covered on desktop");
  test.setTimeout(90_000);
  await openExperience(page);

  const rust = page.getByRole("button", { name: "Rust garment colour" });
  await rust.click();
  await expect(rust).toHaveAttribute("aria-pressed", "true");

  await page.locator(".morph-viewport").scrollIntoViewIfNeeded();
  await page.locator(".garment-viewport").scrollIntoViewIfNeeded();

  await expect(rust).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".swatch-selection")).toHaveText("Rust");
});
