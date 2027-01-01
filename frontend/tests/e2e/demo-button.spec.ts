import { expect, test } from "@playwright/test";
import { mockGarments, openStudio, trackApiRequests } from "./helpers";

test("TRY DEMO renders the saved Clothsy result and illustrative sample without calling the provider", async ({ page }) => {
  const requests = trackApiRequests(page);
  await mockGarments(page);
  await openStudio(page);

  const tryDemo = page.getByRole("button", { name: "TRY DEMO" });
  await expect(tryDemo).toBeEnabled();
  await expect(page.locator("#sample-demo")).toHaveCount(0);
  await tryDemo.click();

  const demo = page.locator("#sample-demo");
  await expect(demo).toBeVisible();
  await expect(demo).toContainText("Choose a sample model.");
  await expect(demo).toContainText("Select a profile to view its garment and try-on result.");

  await page.getByRole("button", { name: "Male sample model — olive green regular-fit T-shirt" }).click();
  await expect(demo).toContainText("Olive green regular-fit T-shirt");
  await expect(demo.locator(".sample-demo__steps img")).toHaveCount(3);
  await expect(demo.getByAltText("Fictional male demo model before the try-on")).toHaveAttribute("src", "/demo/male-model.webp");
  await expect(demo.getByAltText("Olive green regular-fit crew-neck T-shirt used in the live Clothsy test")).toHaveAttribute("src", "/demo/live-olive-garment.png");
  await expect(demo.getByAltText("Actual completed Clothsy try-on result: fictional male model wearing the olive green T-shirt")).toHaveAttribute("src", "/demo/live-olive-tryon.png");
  await expect(demo.locator("a[href=\"/demo/live-olive-garment.png\"]")).toHaveAttribute("download", "");
  await expect(demo.locator("a[href=\"/demo/live-olive-tryon.png\"]")).toHaveAttribute("download", "");
  await expect(demo).toContainText("LIVE PROVIDER RESULT / CLOTHSY");
  await expect(demo).toContainText("returned by a completed Clothsy sandbox try-on");
  await expect(demo).toContainText("SAVED CLOTHSY RESULT / NO NEW PROVIDER REQUEST");
  const liveResult = demo.locator(".sample-demo__steps figure:nth-child(3) img");
  await expect(liveResult).toBeVisible();
  await liveResult.evaluate((image: HTMLImageElement) => image.decode());
  const liveDimensions = await liveResult.evaluate((image: HTMLImageElement) => ({
    width: image.naturalWidth,
    height: image.naturalHeight,
  }));
  expect(liveDimensions.width).toBeGreaterThan(0);
  expect(liveDimensions.height).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Female sample model — sage green casual top" }).click();
  await expect(demo).toContainText("Sage green casual top");
  await expect(demo.getByAltText("Fictional female model wearing a cream casual top")).toHaveAttribute("src", "/demo/female-model.webp");
  await expect(demo.getByAltText("Sage green casual scoop-neck top product image")).toHaveAttribute("src", "/demo/female-garment.webp");
  await expect(demo.getByAltText("Fictional female model wearing the sage green sample top")).toHaveAttribute("src", "/demo/female-sample.webp");
  await expect(demo).toContainText("ILLUSTRATIVE SAMPLE / NO PROVIDER REQUEST");
  for (const image of await demo.locator(".sample-demo__steps figure img").all()) {
    await image.evaluate((element: HTMLImageElement) => element.decode());
    const dimensions = await image.evaluate((element: HTMLImageElement) => ({
      width: element.naturalWidth,
      height: element.naturalHeight,
    }));
    expect(dimensions.width).toBeGreaterThan(0);
    expect(dimensions.height).toBeGreaterThan(0);
  }

  expect(requests.filter((request) => request.method === "POST")).toEqual([]);
  expect(requests.some((request) => request.path === "/demo/tryon")).toBe(false);
  const closeDemo = page.getByRole("button", { name: "CLOSE SAMPLE DEMO" });
  await expect(closeDemo).toHaveAttribute("aria-expanded", "true");
  await closeDemo.click();
  await expect(demo).toHaveCount(0);
  await expect(page.getByRole("button", { name: "TRY DEMO" })).toHaveAttribute("aria-expanded", "false");
});
