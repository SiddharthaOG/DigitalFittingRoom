import { expect, type Page } from "@playwright/test";

export const TEST_PERSON_PATH = "tests/fixtures/test-person.png";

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

export async function mockGarments(page: Page) {
  await page.route("**/garments", (route) => route.fulfill({
    status: 200,
    headers: { "Access-Control-Allow-Origin": "*" },
    json: garments,
  }));
}

export async function openExperience(page: Page) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".monument-loader")).toHaveCount(0, { timeout: 15000 });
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
