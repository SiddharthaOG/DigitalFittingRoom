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
  await expect(result.getByRole("link", { name: /VIEW GENERATED RESULT/ })).toHaveAttribute("href", /mock-tryon-result\.webp$/);
  await expect(page.locator("#studio")).toContainText("REFERENCE MEASUREMENTS / CM — NOT A FIT SCORE");
  await expect(page.locator("#studio")).toContainText("hem:");
  await expect(page.locator("#studio")).toContainText("waist:");
  await expect(page.locator("#studio")).toContainText("shoulder:");

  expect(requests.some((request) => request.method === "POST" && request.path === "/demo/tryon")).toBe(true);
  expect(requests.some((request) => request.method === "GET" && /^\/tryons\/[0-9a-f-]+$/i.test(request.path))).toBe(true);
  expect(requests.some((request) => request.method === "POST" && (request.path === "/sessions" || request.path === "/tryons"))).toBe(false);
  expect(requests.filter((request) => isLegacyPath(request.path))).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("demo 404 offers the manual upload path", async ({ page }) => {
  await mockGarments(page);
  await page.route("**/demo/tryon", (route) => route.fulfill({
    status: 404,
    headers: { "Access-Control-Allow-Origin": "*" },
    json: { detail: "Demo unavailable" },
  }));
  await openStudio(page);

  await page.getByRole("button", { name: /RUN DEMO TRY-ON/ }).click();
  await expect(page.locator(".tryon-status--error")).toContainText("Demo unavailable — use manual upload");
  await expect(page.getByRole("button", { name: /CREATE MY FITTING/ })).toBeVisible();
});
