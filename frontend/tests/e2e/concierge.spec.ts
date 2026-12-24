import { expect, test } from "@playwright/test";
import { mockGarments, openExperience, openStudio } from "./helpers";

test("Fit Concierge follows selected garment and size, preserves focus, and uses responsive placement", async ({ page }, testInfo) => {
  await mockGarments(page);
  await openStudio(page);

  const oversized = page.getByRole("button", { name: /The Oversized Tee oversized/ });
  await oversized.click();
  await page.getByRole("button", { name: "L", exact: true }).click();

  const frameHeader = page.locator(".studio-frame-head");
  const trigger = frameHeader.getByRole("button", { name: /FIT CONCIERGE/ });
  await expect(trigger).toBeVisible();
  const triggerBox = await trigger.boundingBox();
  const headerBox = await frameHeader.boundingBox();
  expect(triggerBox).not.toBeNull();
  expect(headerBox).not.toBeNull();
  if (triggerBox && headerBox) {
    expect(triggerBox.y).toBeGreaterThanOrEqual(headerBox.y - 1);
    expect(triggerBox.y + triggerBox.height).toBeLessThanOrEqual(headerBox.y + headerBox.height + 1);
  }

  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "FIT CONCIERGE" });
  await expect(dialog).toBeVisible();
  const studyHeader = dialog.locator(".concierge-panel__study");
  await expect(studyHeader).toContainText("Oversized Tee");
  await expect(studyHeader).not.toContainText("Everyday Tee");
  await expect(studyHeader).toContainText("SIZE L");
  await expect(studyHeader).toHaveAttribute("data-garment-id", "garment-002");
  await expect(studyHeader).toHaveAttribute("data-selected-size", "L");
  await expect(dialog.locator(".concierge-message--assistant").first()).toContainText("Oversized Tee");
  await expect(dialog.locator(".concierge-message--assistant").first()).not.toContainText("Everyday Tee");

  if (testInfo.project.name === "desktop-chromium") {
    await expect.poll(async () => {
      const previewBox = await page.locator(".studio-frame").boundingBox();
      const panelBox = await dialog.boundingBox();
      if (!previewBox || !panelBox) return -999;
      return panelBox.x - (previewBox.x + previewBox.width);
    }).toBeGreaterThanOrEqual(-1);
  } else {
    const panelBox = await dialog.boundingBox();
    const viewportHeight = page.viewportSize()?.height ?? 844;
    expect(panelBox).not.toBeNull();
    expect(panelBox?.y ?? 0).toBeGreaterThan(0);
    expect((panelBox?.y ?? 0) + (panelBox?.height ?? 0)).toBeGreaterThanOrEqual(viewportHeight - 1);
  }

  const closeButton = dialog.getByRole("button", { name: "Close fit concierge" });
  await expect(closeButton).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const composer = dialog.getByRole("textbox", { name: "ASK ABOUT YOUR FIT" });
  await expect(composer).toBeFocused();
  const focusVisible = await composer.evaluate((element) => ({
    matches: element.matches(":focus-visible"),
    outlineStyle: getComputedStyle(element).outlineStyle,
    outlineWidth: getComputedStyle(element).outlineWidth,
  }));
  expect(focusVisible.matches).toBe(true);
  expect(focusVisible.outlineStyle).not.toBe("none");
  expect(parseFloat(focusVisible.outlineWidth)).toBeGreaterThan(0);

  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(closeButton).toBeFocused();

  await dialog.getByRole("button", { name: "What fabric is this?" }).click();
  const oversizedReply = dialog.locator(".concierge-message--assistant").nth(1);
  await expect(oversizedReply).toContainText("Oversized Tee", { timeout: 5000 });
  await expect(oversizedReply).not.toContainText("Everyday Tee");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0, { timeout: 5000 });
  await expect(trigger).toBeFocused();

  await page.getByRole("button", { name: /The Everyday Tee everyday/ }).click();
  await page.getByRole("button", { name: "M", exact: true }).click();
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(studyHeader).toContainText("Everyday Tee");
  await expect(studyHeader).not.toContainText("Oversized Tee");
  await expect(studyHeader).toContainText("SIZE M");
  await expect(studyHeader).toHaveAttribute("data-garment-id", "garment-001");
  await expect(studyHeader).toHaveAttribute("data-selected-size", "M");
  await expect(dialog.locator(".concierge-message--assistant").first()).toContainText("Everyday Tee");
  await expect(dialog.locator(".concierge-message--assistant").first()).not.toContainText("Oversized Tee");
});

test("Fit Concierge stays neutral when no garment is selected", async ({ page }) => {
  await page.route("**/garments", (route) => route.fulfill({
    status: 200,
    headers: { "Access-Control-Allow-Origin": "*" },
    json: [],
  }));
  await openExperience(page);
  await page.locator("#studio").scrollIntoViewIfNeeded();

  const trigger = page.locator(".studio-frame-head").getByRole("button", { name: /FIT CONCIERGE/ });
  await expect(trigger).toBeVisible();
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "FIT CONCIERGE" });
  await expect(dialog).toBeVisible();
  const studyHeader = dialog.locator(".concierge-panel__study");
  await expect(studyHeader).toContainText("Select a garment to see its reference context");
  await expect(studyHeader).not.toContainText("Everyday Tee");
  await expect(studyHeader).not.toHaveAttribute("data-garment-id");
  await expect(studyHeader).not.toHaveAttribute("data-selected-size");
  const firstMessage = dialog.locator(".concierge-message--assistant").first();
  await expect(firstMessage).toContainText("Select a garment to see its reference context");
  await expect(firstMessage).not.toContainText("Everyday Tee");
});
