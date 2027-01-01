import { expect, test } from "@playwright/test";
import { isLegacyPath, MOCK_MANUAL_TRYON_ID, mockGarments, mockManualTryonApi, openStudio, TEST_PERSON_PATH, trackApiRequests } from "./helpers";

test("consent gates a real B1 mock try-on and renders insufficient data", async ({ page }) => {
  const consoleErrors: string[] = [];
  const requests = trackApiRequests(page);
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await mockGarments(page);
  await mockManualTryonApi(page);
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


test("transient status polling failure retries GET without resubmitting the fitting", async ({ page }) => {
  const requests = trackApiRequests(page);
  let pollAttempts = 0;
  await mockGarments(page);
  await mockManualTryonApi(page);
  await page.route(`**/tryons/${MOCK_MANUAL_TRYON_ID}`, async (route) => {
    pollAttempts += 1;
    if (pollAttempts === 1) {
      await route.fulfill({ status: 500, json: { detail: "Transient status persistence failure" } });
      return;
    }
    await route.fulfill({
      status: 200,
      json: {
        tryon_id: MOCK_MANUAL_TRYON_ID,
        status: "completed",
        result_url: "/editorial/mock-tryon-result.webp",
        fit: {
          status: "insufficient_data",
          overall_score: null,
          confidence: "insufficient_data",
          recommended_size: null,
          reason: "Measured body and garment data are not available.",
          zones: [],
        },
        provider_submission_state: "submitted",
        provider_job_confirmed: true,
      },
    });
  });
  await openStudio(page);

  await page.locator('#studio input[type="file"]').setInputFiles(TEST_PERSON_PATH);
  await page.getByRole("button", { name: "M", exact: true }).click();
  await page.getByRole("checkbox", { name: /I consent to AI try-on generation/ }).click();
  await page.getByRole("button", { name: /CREATE MY FITTING/ }).click();

  await expect(page.locator(".tryon-status--done")).toContainText("YOUR FITTING PREVIEW IS READY", { timeout: 25000 });
  expect(pollAttempts).toBeGreaterThanOrEqual(2);
  expect(requests.filter((request) => request.method === "POST" && request.path === "/tryons")).toHaveLength(1);
  expect(requests.filter((request) => request.method === "GET" && request.path === `/tryons/${MOCK_MANUAL_TRYON_ID}`).length).toBeGreaterThanOrEqual(2);
});


test("manual fitting error retry starts a fresh consent-gated attempt", async ({ page }) => {
  const requests = trackApiRequests(page);
  await mockGarments(page);
  await mockManualTryonApi(page, true);
  await openStudio(page);

  await page.locator('#studio input[type="file"]').setInputFiles(TEST_PERSON_PATH);
  await page.getByRole("button", { name: "M", exact: true }).click();
  await page.getByRole("checkbox", { name: /I consent to AI try-on generation/ }).click();
  await page.getByRole("button", { name: /CREATE MY FITTING/ }).click();

  await expect(page.locator(".tryon-status--error")).toContainText("Check your photo, garment, size, and consent");
  const retry = page.getByRole("button", { name: /TRY A NEW FITTING/ });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.locator(".tryon-status--done")).toContainText("YOUR FITTING PREVIEW IS READY", { timeout: 20000 });

  const sessions = requests.filter((request) => request.method === "POST" && request.path === "/sessions");
  const tryons = requests.filter((request) => request.method === "POST" && request.path === "/tryons");
  expect(sessions).toHaveLength(2);
  expect(tryons).toHaveLength(2);
  expect(sessions.every((request) => request.body?.consent === true)).toBe(true);
  expect(tryons.every((request) => request.body?.consent === true)).toBe(true);
  expect(tryons[0].body?.idempotency_key).not.toBe(tryons[1].body?.idempotency_key);
  expect(requests.filter((request) => isLegacyPath(request.path))).toEqual([]);
});
