import { expect, test } from "@playwright/test";

test("homepage exposes complete search and social metadata", async ({ page, request }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Digital Fitting Room — 3D Virtual Try-On Experience");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://digital-fitting-room.vercel.app/",
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /3D virtual fitting room.*photo-based try-on/i,
  );
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    "content",
    "Digital Fitting Room — Clothes in Context",
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    "https://digital-fitting-room.vercel.app/social-card.png",
  );
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    "content",
    "summary_large_image",
  );

  const structuredData = await page.locator('script[type="application/ld+json"]').textContent();
  expect(JSON.parse(structuredData ?? "{}")).toMatchObject({
    "@type": "SoftwareApplication",
    name: "Digital Fitting Room",
    operatingSystem: "Web",
  });

  const imageResponse = await request.get("/social-card.png");
  expect(imageResponse.status()).toBe(200);
  expect(imageResponse.headers()["content-type"]).toContain("image/png");
  const image = await page.evaluate(async () => {
    const element = new Image();
    element.src = "/social-card.png";
    await element.decode();
    return { width: element.naturalWidth, height: element.naturalHeight };
  });
  expect(image).toEqual({ width: 1200, height: 630 });
});

test("robots and sitemap advertise the production homepage and social image", async ({ request }) => {
  const [robots, sitemap] = await Promise.all([
    request.get("/robots.txt"),
    request.get("/sitemap.xml"),
  ]);
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("Sitemap: https://digital-fitting-room.vercel.app/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  expect(xml).toContain("https://digital-fitting-room.vercel.app/");
  expect(xml).toContain("https://digital-fitting-room.vercel.app/social-card.png");
});
