import { expect, test } from "@playwright/test";
import {
  MOCK_SESSION_ID,
  TEST_PERSON_PATH,
  mockGarments,
  mockManualTryonApi,
  openStudio,
  trackApiRequests,
} from "./helpers";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const SESSION_GARMENT_ID = "00000000-0000-4000-8000-000000000044";

async function openCustomGarmentMode(page: import("@playwright/test").Page) {
  await mockGarments(page);
  await mockManualTryonApi(page);
  await openStudio(page);
  await page.getByRole("button", { name: "ADD GARMENT +" }).click();
}

test("custom garment upload posts multipart image and metadata and uses its session ID for try-on", async ({ page }) => {
  const requests = trackApiRequests(page);
  let uploadPayload: {
    method: string;
    multipart: boolean;
    hasFilename: boolean;
    hasFileMime: boolean;
    filePayloadLength: number;
    hasTitle: boolean;
    hasBrand: boolean;
    hasSizes: boolean;
  } | null = null;

  await openCustomGarmentMode(page);
  await page.route("**/sessions/*/garments", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 200, headers: CORS_HEADERS, body: "" });
      return;
    }

    const request = route.request();
    const contentType = request.headers()["content-type"] ?? "";
    const body = request.postDataBuffer() ?? Buffer.alloc(0);
    const bodyText = body.toString("latin1");
    uploadPayload = {
      method: request.method(),
      multipart: contentType.startsWith("multipart/form-data; boundary="),
      hasFilename: bodyText.includes('filename="test-person.png"'),
      hasFileMime: bodyText.includes("Content-Type: image/png"),
      filePayloadLength: body.length,
      hasTitle: bodyText.includes("Custom Denim Shirt"),
      hasBrand: bodyText.includes("Studio North"),
      hasSizes: bodyText.includes('"M"') && bodyText.includes('"S"'),
    };

    await route.fulfill({
      status: 201,
      headers: CORS_HEADERS,
      json: {
        session_garment_id: SESSION_GARMENT_ID,
        session_id: MOCK_SESSION_ID,
        title: "Custom Denim Shirt",
        brand: "Studio North",
        category: "shirt",
        style_tag: "relaxed",
        sizes: ["M", "S"],
        size_chart: {},
        created_at: "2026-12-28T00:00:00Z",
        expires_at: "2026-12-29T00:00:00Z",
      },
    });
  });

  const garmentInput = page.locator('#studio input[type="file"][aria-label="Upload garment photo"]');
  await garmentInput.setInputFiles(TEST_PERSON_PATH);
  await expect(page.getByRole("img", { name: "Uploaded garment preview" })).toBeVisible();
  await expect(page.locator(".studio-copy")).toContainText("test-person.png");

  await page.getByLabel(/GARMENT NAME/).fill("Custom Denim Shirt");
  await page.getByLabel(/BRAND \(OPTIONAL\)/).fill("Studio North");
  await page.getByRole("button", { name: "Toggle available size S" }).click();
  await page.getByRole("button", { name: "Select fitting size S" }).click();

  const personInput = page.locator('label[data-cursor-label="ADD YOUR PHOTO"] input[type="file"]');
  await personInput.setInputFiles(TEST_PERSON_PATH);
  await page.getByRole("checkbox", { name: /I consent to AI try-on generation/ }).check();
  await page.getByRole("button", { name: /CREATE MY FITTING/ }).click();

  await expect(page.locator(".tryon-status--done")).toContainText(
    "YOUR FITTING PREVIEW IS READY",
    { timeout: 20000 },
  );
  await expect(page.locator(".tryon-status--done").getByRole("link", { name: /VIEW GENERATED RESULT/ }))
    .toHaveAttribute("href", /mock-tryon-result\.webp$/);

  expect(uploadPayload).toEqual({
    method: "POST",
    multipart: true,
    hasFilename: true,
    hasFileMime: true,
    filePayloadLength: expect.any(Number),
    hasTitle: true,
    hasBrand: true,
    hasSizes: true,
  });

  const tryonRequest = requests.find((request) => request.method === "POST" && request.path === "/tryons");
  expect(tryonRequest?.body).toMatchObject({
    session_id: MOCK_SESSION_ID,
    session_garment_id: SESSION_GARMENT_ID,
    selected_size: "S",
    garment_title: "Custom Denim Shirt",
    consent: true,
  });
  expect(tryonRequest?.body).not.toHaveProperty("garment_id");
});

test("a fresh retry after a confirmed failure preserves the uploaded garment and selected size", async ({ page }) => {
  test.setTimeout(90000);
  const requests = trackApiRequests(page);
  let garmentUploadCount = 0;

  await mockGarments(page);
  await mockManualTryonApi(page, true);
  await openStudio(page);
  await page.getByRole("button", { name: "ADD GARMENT +" }).click();

  await page.route("**/sessions/*/garments", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 200, headers: CORS_HEADERS, body: "" });
      return;
    }
    garmentUploadCount += 1;
    await route.fulfill({
      status: 201,
      headers: CORS_HEADERS,
      json: {
        session_garment_id: SESSION_GARMENT_ID,
        session_id: MOCK_SESSION_ID,
        title: "Custom Denim Shirt",
        brand: null,
        category: null,
        style_tag: null,
        sizes: ["M", "S"],
        size_chart: {},
        created_at: "2026-12-28T00:00:00Z",
        expires_at: "2026-12-29T00:00:00Z",
      },
    });
  });

  await page.locator('#studio input[type="file"][aria-label="Upload garment photo"]').setInputFiles(TEST_PERSON_PATH);
  await page.getByLabel(/GARMENT NAME/).fill("Custom Denim Shirt");
  await page.getByRole("button", { name: "Toggle available size S" }).click();
  await page.getByRole("button", { name: "Select fitting size S" }).click();
  await page.locator('label[data-cursor-label="ADD YOUR PHOTO"] input[type="file"]').setInputFiles(TEST_PERSON_PATH);
  await page.getByRole("checkbox", { name: /I consent to AI try-on generation/ }).check();
  await page.getByRole("button", { name: /CREATE MY FITTING/ }).click();

  await expect(page.locator(".tryon-status--error")).toContainText(
    "Check your photo, garment, size, and consent",
    { timeout: 25000 },
  );
  await page.getByRole("button", { name: /TRY A NEW FITTING/ }).click();
  await expect(page.locator(".tryon-status--done")).toContainText(
    "YOUR FITTING PREVIEW IS READY",
    { timeout: 20000 },
  );

  const sessions = requests.filter((request) => request.method === "POST" && request.path === "/sessions");
  const tryons = requests.filter((request) => request.method === "POST" && request.path === "/tryons");
  expect(sessions).toHaveLength(2);
  expect(garmentUploadCount).toBe(2);
  expect(tryons).toHaveLength(2);
  for (const request of tryons) {
    expect(request.body).toMatchObject({
      session_garment_id: SESSION_GARMENT_ID,
      selected_size: "S",
      consent: true,
    });
    expect(request.body).not.toHaveProperty("garment_id");
  }
  expect(tryons[0].body?.idempotency_key).not.toBe(tryons[1].body?.idempotency_key);
});

test("custom garment rejects unsupported and oversized images without enabling submit", async ({ page }) => {
  await openCustomGarmentMode(page);
  const input = page.locator('#studio input[type="file"][aria-label="Upload garment photo"]');
  await expect(input).toHaveAttribute("accept", "image/jpeg,image/png");
  // Bypass the browser's chooser-level accept filter so this test can exercise
  // the component's own rejection handler for files selected via OS overrides.
  await input.evaluate((element: HTMLInputElement) => element.removeAttribute("accept"));

  await input.setInputFiles({
    name: "not-a-garment.gif",
    mimeType: "image/gif",
    buffer: Buffer.from("GIF89a"),
  });
  await expect(page.getByRole("alert")).toContainText("Choose a JPEG or PNG garment photo smaller than 4 MB.");
  await expect(page.getByRole("button", { name: /CREATE MY FITTING/ })).toBeDisabled();

  await input.setInputFiles({
    name: "oversized.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(4 * 1024 * 1024 + 1, 1),
  });
  await expect(page.getByRole("alert")).toContainText("Choose a JPEG or PNG garment photo smaller than 4 MB.");
  await expect(page.getByRole("button", { name: /CREATE MY FITTING/ })).toBeDisabled();
});

test("custom garment preview can be replaced and removed before returning to catalogue", async ({ page }) => {
  await openCustomGarmentMode(page);
  const input = page.locator('#studio input[type="file"][aria-label="Upload garment photo"]');

  await input.setInputFiles(TEST_PERSON_PATH);
  const preview = page.getByRole("img", { name: "Uploaded garment preview" });
  await expect(preview).toBeVisible();

  const replaceLabel = page.locator("label.upload-button").filter({ hasText: "REPLACE GARMENT PHOTO" });
  await expect(replaceLabel).toBeVisible();
  await input.setInputFiles(TEST_PERSON_PATH);
  await expect(preview).toBeVisible();

  await page.getByRole("button", { name: "REMOVE PHOTO" }).click();
  await expect(preview).toHaveCount(0);
  await expect(page.getByRole("button", { name: /CREATE MY FITTING/ })).toBeDisabled();

  await page.getByRole("button", { name: "CATALOGUE GARMENTS" }).click();
  await expect(page.getByRole("button", { name: /The Everyday Tee everyday/ })).toBeVisible();
});

test("custom garment uncertain submission retries with the same key and reuses the same session garment", async ({ page }) => {
  const requests = trackApiRequests(page);
  const customTryonId = "00000000-0000-4000-8000-000000000077";
  let garmentUploadCount = 0;
  const tryonBodies: Record<string, unknown>[] = [];

  await openCustomGarmentMode(page);
  await page.route("**/sessions/*/garments", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 200, headers: CORS_HEADERS, body: "" });
      return;
    }
    garmentUploadCount += 1;
    await route.fulfill({
      status: 201,
      headers: CORS_HEADERS,
      json: {
        session_garment_id: SESSION_GARMENT_ID,
        session_id: MOCK_SESSION_ID,
        title: "Custom Denim Shirt",
        brand: null,
        category: null,
        style_tag: null,
        sizes: ["M", "S"],
        size_chart: {},
        created_at: "2026-12-28T00:00:00Z",
        expires_at: "2026-12-29T00:00:00Z",
      },
    });
  });

  await page.route("**/tryons", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 200, headers: CORS_HEADERS, body: "" });
      return;
    }
    tryonBodies.push(route.request().postDataJSON() as Record<string, unknown>);
    if (tryonBodies.length === 1) {
      await route.fulfill({
        status: 504,
        headers: CORS_HEADERS,
        json: { error: "The provider submission outcome is unknown.", code: "PROVIDER_OUTCOME_UNKNOWN" },
      });
      return;
    }
    await route.fulfill({
      status: 202,
      headers: CORS_HEADERS,
      json: {
        tryon_id: customTryonId,
        provider_status: "processing",
        provider_submission_state: "submitted",
        provider_job_confirmed: true,
        status_url: `/tryons/${customTryonId}`,
      },
    });
  });

  await page.route(`**/tryons/${customTryonId}`, async (route) => {
    await route.fulfill({
      status: 200,
      headers: CORS_HEADERS,
      json: {
        tryon_id: customTryonId,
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
        created_at: "2026-12-28T00:00:00Z",
        completed_at: "2026-12-28T00:00:05Z",
      },
    });
  });

  await page.locator('#studio input[type="file"][aria-label="Upload garment photo"]').setInputFiles(TEST_PERSON_PATH);
  await page.getByLabel(/GARMENT NAME/).fill("Custom Denim Shirt");
  await page.getByRole("button", { name: "Toggle available size S" }).click();
  await page.getByRole("button", { name: "Select fitting size S" }).click();
  await page.locator('label[data-cursor-label="ADD YOUR PHOTO"] input[type="file"]').setInputFiles(TEST_PERSON_PATH);
  await page.getByRole("checkbox", { name: /I consent to AI try-on generation/ }).check();
  await page.getByRole("button", { name: /CREATE MY FITTING/ }).click();

  await expect(page.locator(".tryon-status--submission_unknown")).toContainText("PROVIDER_OUTCOME_UNKNOWN");
  const retry = page.getByRole("button", { name: /RETRY SAME KEY/ });
  await expect(retry).toBeVisible();
  await retry.click();

  await expect(page.locator(".tryon-status--done")).toContainText(
    "YOUR FITTING PREVIEW IS READY",
    { timeout: 25000 },
  );
  await expect(page.locator(".tryon-status--done").getByRole("link", { name: /VIEW GENERATED RESULT/ }))
    .toHaveAttribute("href", /mock-tryon-result\.webp$/);

  const sessions = requests.filter((request) => request.method === "POST" && request.path === "/sessions");
  expect(sessions).toHaveLength(1);
  expect(garmentUploadCount).toBe(1);
  expect(tryonBodies).toHaveLength(2);
  expect(tryonBodies[0].idempotency_key).toBe(tryonBodies[1].idempotency_key);
  expect(tryonBodies[0]).toMatchObject({
    session_id: MOCK_SESSION_ID,
    session_garment_id: SESSION_GARMENT_ID,
    selected_size: "S",
    consent: true,
  });
  expect(tryonBodies[1]).toMatchObject({
    session_id: MOCK_SESSION_ID,
    session_garment_id: SESSION_GARMENT_ID,
    selected_size: "S",
    consent: true,
  });
  expect(tryonBodies[0]).not.toHaveProperty("garment_id");
  expect(tryonBodies[1]).not.toHaveProperty("garment_id");
  const tryonRequests = requests.filter((request) => request.method === "POST" && request.path === "/tryons");
  expect(tryonRequests).toHaveLength(2);
  expect(tryonRequests[0].body?.idempotency_key).toBe(tryonRequests[1].body?.idempotency_key);
});
