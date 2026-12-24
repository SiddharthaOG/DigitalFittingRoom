import { expect, type Page, type Route } from "@playwright/test";

export const TEST_PERSON_PATH = "tests/fixtures/test-person.png";
export const MOCK_SESSION_ID = "00000000-0000-4000-8000-000000000002";
export const MOCK_MANUAL_TRYON_ID = "00000000-0000-4000-8000-000000000001";
export const MOCK_DEMO_TRYON_ID = "00000000-0000-4000-8000-000000000003";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export const garments = [
  {
    garment_id: "garment-001",
    title: "The Everyday Tee",
    image_url: "/editorial/tshirt-front.webp",
    sizes: ["S", "M", "L", "XL"],
    size_chart: {
      unit: "cm",
      sizes: {
        S: { hem: 98, waist: 96, shoulder: 42 },
        M: { hem: 104, waist: 102, shoulder: 44 },
        L: { hem: 110, waist: 108, shoulder: 46 },
        XL: { hem: 116, waist: 114, shoulder: 48 },
      },
    },
    style_tag: "everyday",
  },
  {
    garment_id: "garment-002",
    title: "The Oversized Tee",
    image_url: "/editorial/tshirt-hanger.webp",
    sizes: ["S", "M", "L", "XL"],
    size_chart: {
      unit: "cm",
      sizes: {
        S: { hem: 110, waist: 108, shoulder: 48 },
        M: { hem: 116, waist: 114, shoulder: 50 },
        L: { hem: 122, waist: 120, shoulder: 52 },
        XL: { hem: 128, waist: 126, shoulder: 54 },
      },
    },
    style_tag: "oversized",
  },
];

const completedTryon = (tryonId: string) => ({
  tryon_id: tryonId,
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
  created_at: "2026-12-18T00:00:00Z",
  completed_at: "2026-12-18T00:00:01Z",
});

async function fulfillApi(route: Route, status: number, json: object) {
  if (route.request().method() === "OPTIONS") {
    await route.fulfill({ status: 200, headers: CORS_HEADERS, body: "" });
    return;
  }
  await route.fulfill({ status, headers: CORS_HEADERS, json });
}

export async function mockGarments(page: Page) {
  await page.route("**/garments", (route) => fulfillApi(route, 200, garments));
}

export async function mockManualTryonApi(page: Page, failFirst = false) {
  let submissions = 0;
  await page.route("**/sessions", (route) => fulfillApi(route, 201, {
    session_id: MOCK_SESSION_ID,
    expires_at: "2026-12-19T00:00:00Z",
  }));
  await page.route("**/tryons", async (route) => {
    if (route.request().method() === "OPTIONS") return fulfillApi(route, 200, {});
    submissions += 1;
    if (failFirst && submissions === 1) {
      return fulfillApi(route, 400, { detail: "Try-on request needs a new fitting attempt." });
    }
    return fulfillApi(route, 202, {
      tryon_id: MOCK_MANUAL_TRYON_ID,
      provider_status: "processing",
      status_url: `/tryons/${MOCK_MANUAL_TRYON_ID}`,
    });
  });
  await page.route(`**/tryons/${MOCK_MANUAL_TRYON_ID}`, (route) => fulfillApi(
    route,
    200,
    completedTryon(MOCK_MANUAL_TRYON_ID),
  ));
}

export async function mockDemoTryonApi(page: Page, failFirst = false) {
  let attempts = 0;
  await page.route("**/demo/tryon", async (route) => {
    if (route.request().method() === "OPTIONS") return fulfillApi(route, 200, {});
    attempts += 1;
    if (failFirst && attempts === 1) {
      return fulfillApi(route, 404, { detail: "Demo unavailable" });
    }
    return fulfillApi(route, 202, {
      session_id: MOCK_SESSION_ID,
      tryon_id: MOCK_DEMO_TRYON_ID,
    });
  });
  await page.route(`**/tryons/${MOCK_DEMO_TRYON_ID}`, (route) => fulfillApi(
    route,
    200,
    completedTryon(MOCK_DEMO_TRYON_ID),
  ));
}

export async function openExperience(page: Page) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("main.site-shell")).toHaveJSProperty("inert", false, { timeout: 15000 });
  await expect(page.locator(".monument-loader")).toHaveCount(0, { timeout: 2000 });
}

export async function openStudio(page: Page) {
  await openExperience(page);
  await expect(page.getByRole("button", { name: /The Everyday Tee everyday/ })).toBeVisible();
  await page.locator("#studio").scrollIntoViewIfNeeded();
}

export function isLegacyPath(path: string) {
  return path === "/session" || path === "/tryon" || /^\/tryon\/[^/]+\/status$/.test(path);
}

export type TrackedRequest = {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
};

export function trackApiRequests(page: Page) {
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
