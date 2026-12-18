import { expect, test, type Page } from "@playwright/test";
import { isLegacyPath, mockGarments, openStudio, TEST_PERSON_PATH } from "./helpers";

type TrackedRequest = {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
};

function trackApiRequests(page: Page) {
  const requests: TrackedRequest[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname !== "digital-fitting-room-api.onrender.com") return;

    let body: Record<string, unknown> | null = null;
    const postData = request.postData();
    if (postData) {
      try {
        body = JSON.parse(postData) as Record<string, unknown>;
      } catch {
        body = null;
      }
    }
    requests.push({ method: request.method(), path: url.pathname, body });
  });
  return requests;
}

test("consent gates a real B1 mock try-on and renders insufficient data", async ({ page }) => {
  const consoleErrors: string[] = [];
  const requests = trackApiRequests(page);
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await mockGarments(page);
  await openStudio(page);

  const submit = page.getByRole("button", { name: /CREATE MY FITTING/ });
  const consent = page.getByRole("checkbox", { name: /I consent to AI try-on generation/ });
  const garment = page.getByRole("button", { name: /The Everyday Tee everyday/ });
  const size = page.getByRole("button", { name: "M", exact: true });

  await expect(submit).toBeDisabled();
  await page.locator('#studio input[type="file"]').setInputFiles(TEST_PERSON_PATH);
  await expect(page.locator(".studio-frame-foot")).toContainText("test-person.png");
  await expect(submit).toBeDisabled();

  await expect(garment).toHaveAttribute("aria-pressed", "true");
  await size.click();
  await expect(size).toHaveAttribute("aria-pressed", "true");
  await consent.click();
  await expect(consent).toBeChecked();
  await expect(submit).toBeEnabled();
  await submit.click();

  const result = page.locator(".tryon-status--done");
  await expect(result).toContainText("YOUR FITTING PREVIEW IS READY", { timeout: 20000 });
  await expect(result).toContainText("insufficient data");
  await expect(result).toContainText("INSUFFICIENT DATA — A RELIABLE FIT ASSESSMENT IS NOT AVAILABLE.");
  await expect(result.getByRole("link", { name: /VIEW GENERATED RESULT/ })).toHaveAttribute("href", /mock-tryon-result\.webp$/);
  await expect(page.locator("#studio")).toContainText("REFERENCE MEASUREMENTS / CM — NOT A FIT SCORE");
  await expect(page.locator("#studio")).toContainText("hem:");
  await expect(page.locator("#studio")).toContainText("waist:");
  await expect(page.locator("#studio")).toContainText("shoulder:");

  const sessionRequest = requests.find((request) => request.method === "POST" && request.path === "/sessions");
  const tryonRequest = requests.find((request) => request.method === "POST" && request.path === "/tryons");
  const polls = requests.filter((request) => request.method === "GET" && /^\/tryons\/[0-9a-f-]+$/i.test(request.path));

  expect(sessionRequest?.body).toMatchObject({ consent: true });
  expect(tryonRequest?.body).toMatchObject({
    consent: true,
    garment_id: "garment-001",
    garment_title: "The Everyday Tee",
  });
  expect(tryonRequest?.body?.idempotency_key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  expect(polls.length).toBeGreaterThan(0);
  expect(requests.filter((request) => isLegacyPath(request.path))).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
