import { expect, test } from "@playwright/test";
import { mockGarments, openStudio } from "./helpers";

const disclaimer =
  "Reference information only; not a fit recommendation or a guaranteed measurement.";

test("Fit Concierge sends selected catalogue context to the backend without client fit scores", async ({ page }) => {
  await mockGarments(page);

  await page.route("**/concierge/ask", async (route) => {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 200, headers: corsHeaders, body: "" });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: corsHeaders,
      contentType: "application/json",
      body: JSON.stringify({
        answer: "The Oversized Tee lists sizes S, M, L, and XL. The current selection is size L.",
        suggested_action: { type: "explain", value: "size_chart" },
        disclaimer,
      }),
    });
  });

  await openStudio(page);
  await page.getByRole("button", { name: /The Oversized Tee oversized/ }).click();
  await page.getByRole("button", { name: "L", exact: true }).click();

  const trigger = page.getByRole("button", { name: /ASK FIT CONCIERGE/ });
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "FIT CONCIERGE" });
  await expect(dialog).toBeVisible();

  const requestPromise = page.waitForRequest((request) =>
    request.url().endsWith("/concierge/ask") && request.method() === "POST",
  );
  await dialog.getByRole("button", { name: "What sizes are available?" }).click();
  const request = await requestPromise;
  const payload = request.postDataJSON() as Record<string, unknown>;

  expect(payload).toMatchObject({
    question: "What sizes are available?",
    garment_id: "garment-002",
    garment_title: "The Oversized Tee",
    selected_size: "L",
  });
  expect(payload.available_sizes).toEqual(["S", "M", "L", "XL"]);
  expect(payload.fit).toBeUndefined();

  const reply = dialog.locator(".concierge-message--assistant").last();
  await expect(reply).toContainText("The Oversized Tee lists sizes S, M, L, and XL");
  await expect(dialog.locator(".concierge-disclaimer")).toHaveText(disclaimer);
});
