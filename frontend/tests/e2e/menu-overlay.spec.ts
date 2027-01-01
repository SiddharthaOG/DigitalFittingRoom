import { expect, test } from "@playwright/test";
import { mockGarments, openExperience } from "./helpers";

test("menu locks scroll, closes with Escape, and navigates to The Approach", async ({ page }) => {
  await mockGarments(page);
  await openExperience(page);

  const openButton = page.getByRole("button", { name: "ENTER THE STUDIO", exact: true });
  await openButton.click();
  const dialog = page.getByRole("dialog", { name: "Digital Fitting Room index", exact: true });
  await expect(dialog).toBeVisible();
  await expect(openButton).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("html")).toHaveClass(/is-scroll-locked/);
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");

  const externalLinks = dialog.locator('.index-menu__nav a[href^="https://"], .index-menu__social a[href^="https://"]');
  await expect(externalLinks).toHaveCount(4);
  for (const link of await externalLinks.all()) {
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }

  if (page.viewportSize()?.width === 390) {
    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
  }

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0, { timeout: 5000 });
  await expect(openButton).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("html")).not.toHaveClass(/is-scroll-locked/);
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");

  await openButton.click();
  await expect(dialog).toBeVisible();
  const approachLink = dialog.locator('.index-menu__nav a[href="#approach"]');
  await expect(approachLink.locator(".index-menu__row-label-wrap")).toHaveCSS("opacity", "1");
  await approachLink.click();
  await expect(dialog).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator("html")).not.toHaveClass(/is-scroll-locked/);
  await expect.poll(() => page.locator("#approach").evaluate((element) => (
    element.getBoundingClientRect().top
  ))).toBeGreaterThanOrEqual(60);
  await expect.poll(() => page.locator("#approach").evaluate((element) => (
    element.getBoundingClientRect().top
  ))).toBeLessThan(200);
});
