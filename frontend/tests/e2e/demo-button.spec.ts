import { expect, test } from "@playwright/test";
import { isLegacyPath, mockDemoTryonApi, mockGarments, openStudio, trackApiRequests } from "./helpers";

test("one-tap demo creates and polls a mock try-on without manual consent", async ({ page }) => {
  const consoleErrors: string[] = [];
  const requests = trackApiRequests(page);
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await mockGarments(page);
  await mockDemoTryonApi(page);
  await openStudio(page);

  const demoButton = page.getByRole("button", { name: /RUN DEMO TRY-ON/ });
  await expect(page.getByRole("checkbox", { name: /I consent to AI try-on generation/ })).not.toBeChecked();
  await expect(page.locator(".studio-preview img")).toHaveCount(0);
  await expect(demoButton).toBeEnabled();
  await expect(page.locator(".demo-tryon-label")).toHaveText("Demo try-on — uses a bundled demo person with pre-granted consent");
  await demoButton.click();

  const result = page.locator(".tryon-status--done");
  await expect(result).toContainText("YOUR FITTING PREVIEW IS READY", { timeout: 20000 });
  await expect(result).toContainText("insufficient data");
  await expect(result).toContainText("INSUFFICIENT DATA — A RELIABLE FIT ASSESSMENT IS NOT AVAILABLE.");
  await expect(page.locator(".studio-preview__result")).toHaveAttribute("src", /mock-tryon-result\.webp$/);
  await expect(page.locator(".studio-demo-result-meta")).toContainText("CONFIDENCE / insufficient data");
  await expect(page.locator(".studio-demo-result-meta")).toContainText("A reliable fit assessment is not available");
  await expect(page.locator(".studio-demo-result-meta")).toContainText("REFERENCE MEASUREMENTS / CM");
  await expect(page.locator(".studio-demo-result-meta")).toContainText("hem");
  await expect(result.getByRole("link", { name: /VIEW DEMO PREVIEW/ })).toHaveAttribute("href", /mock-tryon-result\.webp$/);
  await expect(page.locator(".studio-frame-foot")).toContainText("DEMO PREVIEW READY");
  await expect(page.locator(".studio-frame-foot")).not.toContainText("WAITING FOR YOU");
  await expect(page.locator("#studio")).toContainText("REFERENCE MEASUREMENTS / CM — NOT A FIT SCORE");
  await expect(page.locator("#studio")).toContainText("hem:");
  await expect(page.locator("#studio")).toContainText("waist:");
  await expect(page.locator("#studio")).toContainText("shoulder:");

  expect(requests.some((request) => request.method === "POST" && request.path === "/demo/tryon")).toBe(true);
  expect(requests.some((request) => request.method === "GET" && /^\/tryons\/[0-9a-f-]+$/i.test(request.path))).toBe(true);
  expect(requests.some((request) => request.method === "POST" && (request.path === "/sessions" || request.path === "/tryons"))).toBe(false);
  expect(requests.filter((request) => isLegacyPath(request.path))).toEqual([]);
  expect(consoleErrors).toEqual([]);

  await page.getByRole("button", { name: /The Oversized Tee oversized/ }).click();
  await expect(page.locator(".studio-preview__result")).toHaveCount(0);
  await expect(page.locator(".studio-result-cleared")).toContainText("New session");
  await expect(page.locator(".tryon-status--done")).toHaveCount(0);
});

test("demo 404 offers manual upload and the demo retry works", async ({ page }) => {
  await mockGarments(page);
  await mockDemoTryonApi(page, true);
  await openStudio(page);

  await page.getByRole("button", { name: /RUN DEMO TRY-ON/ }).click();
  await expect(page.locator(".tryon-status--error")).toContainText("Demo unavailable — use manual upload");
  await expect(page.getByRole("button", { name: /CREATE MY FITTING/ })).toBeVisible();
  const retry = page.getByRole("button", { name: /TRY DEMO AGAIN/ });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.locator(".studio-preview__result")).toBeVisible();
  await expect(page.locator(".studio-frame-foot")).toContainText("DEMO PREVIEW READY");
});
