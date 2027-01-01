# M6 — SEO and social sharing

## What changed

- Reworked the homepage title and description around the product's actual experience: 3D garment inspection, colourway previews, and photo-based virtual try-on.
- Added Open Graph and large Twitter/X card metadata, including a dedicated 1200 × 630 social image and descriptive alt text.
- Added `SoftwareApplication` JSON-LD for the browser-based product.
- Updated the XML sitemap with the homepage and its social image; retained the crawlable robots policy.
- Added browser checks for metadata, structured data, social-image delivery and dimensions, robots, and sitemap entries.

## Social image

`frontend/public/social-card.png` is the production share image. Its editable vector source is `frontend/public/social-card.svg`. The image is a custom editorial composition using the site's warm-paper and olive palette, with a garment study and concise product positioning.

## Verification boundary

Local checks validate the generated page metadata and static assets. Search-engine indexing, rich-result eligibility, and previews rendered by third-party social platforms depend on their crawlers and caches; those outcomes are not asserted by local tests.
