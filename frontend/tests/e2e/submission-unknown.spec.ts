import { expect, test, type Page, type Route } from "@playwright/test";
import {
  isLegacyPath,
  MOCK_MANUAL_TRYON_ID,
  MOCK_SESSION_ID,
  mockGarments,
  openStudio,
  TEST_PERSON_PATH,
  trackApiRequests,
} from "./helpers";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const completedTryon = (tryonId: string) => ({
  tryon_id: tryonId,
  status: "completed",
  provider_submission_state: "submitted",
  provider_job_confirmed: true,
  last_error_code: null,
  result_url: "/editorial/mock-tryon-result.webp",
  fit: {
    status: "insufficient_data",
    overall_score: null,
    confidence: "insufficient_data",
    recommended_size: null,
    reason: "Measured body and garment data are not available.",
    zones: [],
  },
  created_at: "2026-12-26T00:00:00Z",
  completed_at: "2026-12-26T00:00:01Z",
});

async function fulfillApi(route: Route, status: number, json: object) {
  if (route.request().method() === "OPTIONS") {
    await route.fulfill({ status: 200, headers: CORS_HEADERS, body: "" });
    return;
  }
  await route.fulfill({ status, headers: CORS_HEADERS, json });
}

async function prepareAndSubmitManualTryon(page: Page) {
  await page.locator('#studio input[type="file"]').setInputFiles(TEST_PERSON_PATH);
  await page.getByRole("button", { name: "M", exact: true }).click();
  await page.getByRole("checkbox", { name: /I consent to AI try-on generation/ }).click();
  await page.getByRole("button", { name: /CREATE MY FITTING/ }).click();
}

async function expectSubmissionControlsLocked(page: Page) {
  await expect(page.getByRole("button", { name: /The Everyday Tee everyday/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: "M", exact: true })).toBeDisabled();
  await expect(page.locator('#studio input[type="file"]')).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: /I consent to AI try-on generation/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /CREATE MY FITTING/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /RUN DEMO TRY-ON/ })).toBeDisabled();
  await expect(page.locator(".upload-button")).toContainText("AWAITING CONFIRMATION");
  await expect(page.locator(".studio-frame-foot")).toContainText("AWAITING CONFIRMATION");
}

test("submission_unknown locks controls and recovers via CHECK STATUS without resubmitting", async ({ page }) => {
  const requests = trackApiRequests(page);
  let statusChecks = 0;

  await mockGarments(page);
  await page.route("**/sessions", (route) => fulfillApi(route, 201, {
    session_id: MOCK_SESSION_ID,
    expires_at: "2026-12-27T00:00:00Z",
  }));
  await page.route("**/tryons", (route) => fulfillApi(route, 202, {
    tryon_id: MOCK_MANUAL_TRYON_ID,
    provider_status: "submission_unknown",
    status_url: `/tryons/${MOCK_MANUAL_TRYON_ID}`,
    provider_submission_state: "unknown",
    provider_job_confirmed: false,
    last_error_code: "PROVIDER_OUTCOME_UNKNOWN",
  }));
  await page.route(`**/tryons/${MOCK_MANUAL_TRYON_ID}`, async (route) => {
    if (route.request().method() === "OPTIONS") return fulfillApi(route, 200, {});
    statusChecks += 1;
    return fulfillApi(route, 200, completedTryon(MOCK_MANUAL_TRYON_ID));
  });

  await openStudio(page);
  await prepareAndSubmitManualTryon(page);

  const statusBox = page.locator(".tryon-status--submission_unknown");
  await expect(statusBox).toBeVisible();
  await expect(statusBox).toContainText("PROVIDER_OUTCOME_UNKNOWN");
  await expectSubmissionControlsLocked(page);

  const checkStatus = page.getByRole("button", { name: /CHECK STATUS/ });
  const retrySameKey = page.getByRole("button", { name: /RETRY SAME KEY/ });
  await expect(checkStatus).toBeVisible();
  await expect(retrySameKey).toBeVisible();

  await checkStatus.click();
  await expect(page.locator(".tryon-status--done")).toContainText("YOUR FITTING PREVIEW IS READY", { timeout: 20000 });

  expect(statusChecks).toBe(1);
  expect(requests.filter((r) => r.method === "POST" && r.path === "/sessions")).toHaveLength(1);
  expect(requests.filter((r) => r.method === "POST" && r.path === "/tryons")).toHaveLength(1);
  expect(requests.filter((r) => isLegacyPath(r.path))).toEqual([]);
});

test("504 timeout recovers via RETRY SAME KEY with identical idempotency_key and single session", async ({ page }) => {
  const requests = trackApiRequests(page);
  let submissions = 0;

  await mockGarments(page);
  await page.route("**/sessions", (route) => fulfillApi(route, 201, {
    session_id: MOCK_SESSION_ID,
    expires_at: "2026-12-27T00:00:00Z",
  }));
  await page.route("**/tryons", async (route) => {
    if (route.request().method() === "OPTIONS") return fulfillApi(route, 200, {});
    submissions += 1;
    if (submissions === 1) {
      return fulfillApi(route, 504, {
        error: "Clothsy request timed out; provider outcome may be unknown",
        code: "PROVIDER_TIMEOUT",
      });
    }
    return fulfillApi(route, 202, {
      tryon_id: MOCK_MANUAL_TRYON_ID,
      provider_status: "processing",
      status_url: `/tryons/${MOCK_MANUAL_TRYON_ID}`,
      provider_submission_state: "submitted",
      provider_job_confirmed: true,
      last_error_code: null,
    });
  });
  await page.route(`**/tryons/${MOCK_MANUAL_TRYON_ID}`, (route) => fulfillApi(
    route,
    200,
    completedTryon(MOCK_MANUAL_TRYON_ID),
  ));

  await openStudio(page);
  await prepareAndSubmitManualTryon(page);

  const statusBox = page.locator(".tryon-status--submission_unknown");
  await expect(statusBox).toBeVisible();
  await expect(statusBox).toContainText("PROVIDER_TIMEOUT");
  await expectSubmissionControlsLocked(page);
  await expect(page.getByRole("button", { name: /CHECK STATUS/ })).toHaveCount(0);

  const retrySameKey = page.getByRole("button", { name: /RETRY SAME KEY/ });
  await expect(retrySameKey).toBeVisible();
  await retrySameKey.click();

  await expect(page.locator(".tryon-status--done")).toContainText("YOUR FITTING PREVIEW IS READY", { timeout: 20000 });

  const sessions = requests.filter((r) => r.method === "POST" && r.path === "/sessions");
  const tryons = requests.filter((r) => r.method === "POST" && r.path === "/tryons");
  expect(sessions).toHaveLength(1);
  expect(tryons).toHaveLength(2);
  expect(tryons[0].body?.session_id).toBe(MOCK_SESSION_ID);
  expect(tryons[1].body?.session_id).toBe(MOCK_SESSION_ID);
  expect(tryons[0].body?.idempotency_key).toBeTruthy();
  expect(tryons[0].body?.idempotency_key).toBe(tryons[1].body?.idempotency_key);
  expect(requests.filter((r) => isLegacyPath(r.path))).toEqual([]);
});

test("503 PROVIDER_PERSISTENCE_FAILED locks UI and hides duplicate/retry actions", async ({ page }) => {
  const requests = trackApiRequests(page);

  await mockGarments(page);
  await page.route("**/sessions", (route) => fulfillApi(route, 201, {
    session_id: MOCK_SESSION_ID,
    expires_at: "2026-12-27T00:00:00Z",
  }));
  await page.route("**/tryons", (route) => fulfillApi(route, 503, {
    error: "Clothsy accepted this fitting, but saving its status failed. Do not submit a new fitting.",
    code: "PROVIDER_PERSISTENCE_FAILED",
  }));

  await openStudio(page);
  await prepareAndSubmitManualTryon(page);

  const statusBox = page.locator(".tryon-status--submission_unknown");
  await expect(statusBox).toBeVisible();
  await expect(statusBox).toContainText("PROVIDER_PERSISTENCE_FAILED");
  await expect(statusBox).toContainText("Do not submit a new fitting.");
  await expectSubmissionControlsLocked(page);

  await expect(page.getByRole("button", { name: /RETRY SAME KEY/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /CHECK STATUS/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /TRY A NEW FITTING/ })).toHaveCount(0);

  expect(requests.filter((r) => r.method === "POST" && r.path === "/sessions")).toHaveLength(1);
  expect(requests.filter((r) => r.method === "POST" && r.path === "/tryons")).toHaveLength(1);
  expect(requests.filter((r) => isLegacyPath(r.path))).toEqual([]);
});
