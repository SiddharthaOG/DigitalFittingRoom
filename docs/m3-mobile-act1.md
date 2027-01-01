# M3 - Mobile Act I layout fixes

M3 tightens the opening garment study for compact portrait screens and short landscape viewports without changing the visual direction, 3D scene, asset pipeline, or API behaviour.

## What changed

- The garment frame now constrains its grid children to the available width. This fixes a 320px viewport case where the caption's intrinsic content widened the frame's top line, canvas stage, and caption beyond the visible panel.
- The caption uses a compact two-column layout on mobile. Its copy can wrap while the three colour controls retain non-shrinking 48px targets.
- The technical topline can truncate its secondary label instead of forcing the panel wider.
- Short landscape viewports (up to 560px tall and wider than 700px) use a tighter two-column opening layout with reduced heading and spacing sizes.
- The existing process-card mobile overrides remain intact.

## Verification

- Playwright mobile Chromium: 8/8 tests passed, including 320px, 360px, 390px, and 412px portrait layouts and the 844x390 short-landscape layout.
- Coverage checks the garment frame's internal bounds, colour-control hit areas and selection, existing mobile navigation/process/scroll behaviour, and horizontal overflow.
- The mobile browser project uses Chromium viewport/touch emulation. This is not physical Android-device validation; GPU, thermal, and handset-specific behaviour remain outside this milestone's verified evidence.
- ESLint passed. The TypeScript/Vite production build passed (630 modules transformed).
