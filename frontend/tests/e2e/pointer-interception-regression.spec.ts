import { expect, test, type Route } from "@playwright/test";
import { mockGarments, openStudio, TEST_PERSON_PATH } from "./helpers";

const tryonId = "00000000-0000-4000-8000-000000000001";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

async function fulfill(route: Route, status: number, json: object) {
  if (route.request().method() === "OPTIONS") {
    await route.fulfill({ status: 200, headers: corsHeaders, body: "" });
    return;
  }
  await route.fulfill({ status, headers: corsHeaders, json });
}

test("Act III controls accept real mouse clicks without canvas interception", async ({ page }) => {
  await mockGarments(page);
  await page.route("**/sessions", (route) => fulfill(route, 201, {
    session_id: "00000000-0000-4000-8000-000000000002",
    expires_at: "2026-12-19T00:00:00Z",
  }));
  await page.route("**/tryons", (route) => fulfill(route, 202, {
    tryon_id: tryonId,
    provider_status: "processing",
    status_url: `/tryons/${tryonId}`,
  }));
  await page.route(`**/tryons/${tryonId}`, (route) => fulfill(route, 200, {
    tryon_id: tryonId,
    status: "done",
    result_url: "/editorial/mock-tryon-result.webp",
    fit: {
      status: "insufficient_data",
      overall_score: null,
      confidence: "insufficient_data",
      recommended_size: null,
      reason: "Measured body and garment data are not available.",
      zones: [],
    },
    created_at: "2026-12-18T00:00:00Z",
    completed_at: "2026-12-18T00:00:01Z",
  }));
  await openStudio(page);

  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.locator(".upload-button").click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(TEST_PERSON_PATH);
  await expect(page.locator(".studio-frame-foot")).toContainText("test-person.png");

  const size = page.getByRole("button", { name: "M", exact: true });
  await size.click();
  await expect(size).toHaveAttribute("aria-pressed", "true");

  const consent = page.getByRole("checkbox", { name: /I consent to AI try-on generation/ });
  await consent.click();
  await expect(consent).toBeChecked();

  const submit = page.getByRole("button", { name: /CREATE MY FITTING/ });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.locator(".tryon-status--done")).toContainText("INSUFFICIENT DATA", { timeout: 10000 });
});
