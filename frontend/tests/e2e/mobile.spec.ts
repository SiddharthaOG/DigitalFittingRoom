import { expect, test } from "@playwright/test";
import { computeStudyYaw } from "../../src/lib/mobileYaw";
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

test("mobile Act I scroll keeps garment readable, yaw bounded, and viewport stable at 390px and 360px", async ({ page }) => {
  await mockGarments(page);
  await openExperience(page);
  await page.evaluate(() => document.fonts.ready);

  for (const size of [{ width: 390, height: 844 }, { width: 360, height: 800 }]) {
    await page.setViewportSize(size);
    const viewport = page.locator(".garment-viewport");
    const canvasLayer = page.locator(".story-canvas-layer");
    const scrollPositions = [0, 140, 280, 420, 560, 420, 280, 140, 0];

    for (const position of scrollPositions) {
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), position);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(Math.max(0, position - 2));
      await expect(viewport).toBeVisible();
      const viewportBox = await viewport.boundingBox();
      expect(viewportBox?.width ?? 0).toBeGreaterThan(100);
      expect(viewportBox?.height ?? 0).toBeGreaterThan(100);

      const canvasBox = await canvasLayer.boundingBox();
      expect(canvasBox?.width ?? 0).toBeGreaterThanOrEqual(size.width - 1);
      expect(canvasBox?.height ?? 0).toBeGreaterThanOrEqual(size.height - 1);
      const canvas = page.locator(".story-canvas-layer canvas");
      await expect(canvas).toHaveCount(1);
      const canvasDimensions = await canvas.evaluate((element: HTMLCanvasElement) => ({
        width: element.width,
        height: element.height,
        rect: element.getBoundingClientRect().toJSON(),
      }));
      expect(canvasDimensions.width).toBeGreaterThan(0);
      expect(canvasDimensions.height).toBeGreaterThan(0);
      expect(canvasDimensions.rect.width).toBeGreaterThan(0);
      expect(canvasDimensions.rect.height).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  }

  for (let elapsed = 0; elapsed <= 120; elapsed += 0.25) {
    for (const pointerX of [-1, -0.5, 0, 0.5, 1]) {
      const yaw = computeStudyYaw(elapsed, pointerX, false, true);
      expect(yaw).toBeGreaterThanOrEqual(-0.35);
      expect(yaw).toBeLessThanOrEqual(0.35);
    }
  }
  expect(computeStudyYaw(0, 0, false, false)).not.toBe(computeStudyYaw(30, 0, false, false));
});

test("mobile navbar is opaque and section anchors land below the fixed header", async ({ page }) => {
  await mockGarments(page);
  await openExperience(page);
  await page.evaluate(() => document.fonts.ready);

  const nav = page.locator(".site-nav");
  const navBox = await nav.boundingBox();
  expect(navBox).not.toBeNull();
  const navStyles = await nav.evaluate((element) => {
    const computed = getComputedStyle(element);
    return {
      backgroundColor: computed.backgroundColor,
      borderBottomColor: computed.borderBottomColor,
      borderBottomWidth: computed.borderBottomWidth,
      backdropFilter: computed.backdropFilter,
    };
  });
  const paper = await page.locator("html").evaluate((element) => getComputedStyle(element).getPropertyValue("--paper").trim());
  const paperColor = await page.evaluate((value) => {
    const probe = document.createElement("span");
    probe.style.color = value;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, paper);
  expect(navStyles.backgroundColor).toBe(paperColor);
  expect(navStyles.backdropFilter).toBe("none");
  expect(parseFloat(navStyles.borderBottomWidth)).toBeGreaterThanOrEqual(1);

  const anchors = [
    { href: "#approach", target: "#approach", heading: "#digital-body-title" },
    { href: "#process", target: "#process", heading: "#process-title" },
    { href: "#studio", target: "#studio", heading: "#studio-title" },
  ];
  for (const anchor of anchors) {
    await page.locator(`a[href="${anchor.href}"]:visible`).first().click();
    const target = page.locator(anchor.target);
    await expect.poll(() => target.evaluate((element) => {
      const top = element.getBoundingClientRect().top;
      return top >= 60 && top <= 200;
    })).toBe(true);
    const box = await target.boundingBox();
    expect(box?.y ?? -1, `${anchor.target} landing position`).toBeGreaterThanOrEqual(60);
    expect(box?.y ?? 9999, `${anchor.target} landing position`).toBeLessThanOrEqual(200);
    const headingBox = await page.locator(anchor.heading).boundingBox();
    expect(headingBox?.y ?? -1, `${anchor.target} heading must clear the fixed navbar`).toBeGreaterThanOrEqual((navBox?.height ?? 72) - 1);
  }

  await page.goBack();
  await expect(page).toHaveURL(/#process$/);
  await expect.poll(() => page.locator("#process").evaluate((element) => element.getBoundingClientRect().top)).toBeGreaterThanOrEqual(60);
  await page.goBack();
  await expect(page).toHaveURL(/#approach$/);
  await expect.poll(() => page.locator("#approach").evaluate((element) => element.getBoundingClientRect().top)).toBeGreaterThanOrEqual(60);
});

test("mobile process card illustrations remain inside consistent visual frames", async ({ page }) => {
  await mockGarments(page);
  await openExperience(page);
  await page.evaluate(() => document.fonts.ready);

  const cards = page.locator(".process-card");
  await expect(cards).toHaveCount(3);
  await cards.nth(0).scrollIntoViewIfNeeded();
  await expect.poll(() => cards.evaluateAll((items) => (
    items.every((card) => Number(getComputedStyle(card).opacity) >= 0.999)
  ))).toBe(true);

  const visualHeights: number[] = [];
  for (let index = 0; index < 3; index += 1) {
    const card = cards.nth(index);
    const visual = card.locator(".process-visual");
    const cardBox = await card.boundingBox();
    const visualBox = await visual.boundingBox();
    expect(cardBox).not.toBeNull();
    expect(visualBox).not.toBeNull();
    if (!cardBox || !visualBox) continue;
    expect(visualBox.y).toBeGreaterThanOrEqual(cardBox.y - 1);
    expect(visualBox.y + visualBox.height).toBeLessThanOrEqual(cardBox.y + cardBox.height + 1);
    visualHeights.push(visualBox.height);

    const figures = card.locator(".process-visual__figure");
    await expect(figures).toHaveCount(2);
    for (const figure of await figures.all()) {
      const figureBox = await figure.boundingBox();
      expect(figureBox).not.toBeNull();
      if (!figureBox) continue;
      expect(figureBox.x).toBeGreaterThanOrEqual(visualBox.x - 1);
      expect(figureBox.y).toBeGreaterThanOrEqual(visualBox.y - 1);
      expect(figureBox.x + figureBox.width).toBeLessThanOrEqual(visualBox.x + visualBox.width + 1);
      expect(figureBox.y + figureBox.height).toBeLessThanOrEqual(visualBox.y + visualBox.height + 1);
    }

    const cardControls = await card.locator("button:visible, a:visible, [role='button']:visible").all();
    for (const control of cardControls) {
      const box = await control.boundingBox();
      expect(box?.height ?? 0, `card ${index + 1} interactive target height`).toBeGreaterThanOrEqual(44);
    }
  }
  expect(Math.max(...visualHeights) - Math.min(...visualHeights)).toBeLessThanOrEqual(1.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("mobile viewport matrix remains overflow-free through portrait, landscape, and resize transitions", async ({ page }) => {
  await mockGarments(page);
  await openExperience(page);
  await page.evaluate(() => document.fonts.ready);

  const profiles = [
    { width: 320, height: 740 },
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 412, height: 915 },
    { width: 844, height: 390 },
    { width: 390, height: 844 },
  ];
  for (const profile of profiles) {
    await page.setViewportSize(profile);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const nav = page.locator(".site-nav");
    const navBox = await nav.boundingBox();
    expect(navBox?.width ?? 0).toBeLessThanOrEqual(profile.width + 1);
    const canvas = page.locator(".story-canvas-layer canvas");
    await expect(canvas).toHaveCount(1);
    const canvasBox = await canvas.boundingBox();
    expect(canvasBox?.width ?? 0).toBeGreaterThan(0);
    expect(canvasBox?.height ?? 0).toBeGreaterThan(0);
  }
});

test("mobile colour swatches expose 44px touch targets and remain selectable", async ({ page }) => {
  await mockGarments(page);
  await openExperience(page);
  await page.evaluate(() => document.fonts.ready);

  const swatches = page.locator(".swatch-dock .swatch:visible");
  await expect(swatches.first()).toBeVisible();
  const count = await swatches.count();
  expect(count).toBeGreaterThan(1);
  for (const swatch of await swatches.all()) {
    const box = await swatch.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await swatches.nth(1).click();
  await expect(swatches.nth(1)).toHaveClass(/is-active/);
});

test("compact mobile Act I keeps the garment frame and colour controls inside the visual", async ({ page }) => {
  await mockGarments(page);
  await openExperience(page);
  await page.evaluate(() => document.fonts.ready);

  for (const size of [{ width: 320, height: 740 }, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 412, height: 915 }]) {
    await page.setViewportSize(size);
    const visual = page.locator(".hero-visual");
    const visualBox = await visual.boundingBox();
    expect(visualBox).not.toBeNull();
    if (!visualBox) continue;

    for (const selector of [".visual-topline", ".visual-stage", ".visual-caption"]) {
      const box = await visual.locator(selector).boundingBox();
      expect(box, `${size.width}px ${selector} must have a layout box`).not.toBeNull();
      if (!box) continue;
      expect(box.x).toBeGreaterThanOrEqual(visualBox.x - 1.5);
      expect(box.x + box.width).toBeLessThanOrEqual(visualBox.x + visualBox.width + 1.5);
    }

    const caption = visual.locator(".visual-caption");
    const captionBox = await caption.boundingBox();
    const copyBox = await caption.locator(".caption-copy").boundingBox();
    const dockBox = await caption.locator(".swatch-dock").boundingBox();
    expect(captionBox).not.toBeNull();
    expect(copyBox).not.toBeNull();
    expect(dockBox).not.toBeNull();
    if (captionBox && copyBox && dockBox) {
      expect(copyBox.x).toBeGreaterThanOrEqual(captionBox.x - 1);
      expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(captionBox.x + captionBox.width + 1);
      expect(dockBox.x + dockBox.width).toBeLessThanOrEqual(captionBox.x + captionBox.width + 1);
    }

    const swatches = visual.locator(".swatch-dock .swatch:visible");
    await expect(swatches).toHaveCount(3);
    for (const swatch of await swatches.all()) {
      const box = await swatch.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await swatches.nth(1).click();
    await expect(swatches.nth(1)).toHaveClass(/is-active/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test("short landscape Act I keeps its two-column composition within the viewport", async ({ page }) => {
  await mockGarments(page);
  await openExperience(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.evaluate(() => document.fonts.ready);

  const hero = page.locator(".hero-section");
  const heroBox = await hero.boundingBox();
  const copyBox = await hero.locator(".hero-copy").boundingBox();
  const visualBox = await hero.locator(".hero-visual").boundingBox();
  expect(heroBox).not.toBeNull();
  expect(copyBox).not.toBeNull();
  expect(visualBox).not.toBeNull();
  expect(await hero.evaluate((element) => getComputedStyle(element).display)).toBe("grid");
  if (heroBox && copyBox && visualBox) {
    expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(heroBox.x + heroBox.width + 1);
    expect(visualBox.x + visualBox.width).toBeLessThanOrEqual(heroBox.x + heroBox.width + 1);
    expect(visualBox.height).toBeGreaterThanOrEqual(420);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
