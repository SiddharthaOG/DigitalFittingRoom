# Frontend Architecture

## Active composition
`App` owns page-level state and composes Loader, CustomCursor, GarmentView, Navbar, HeroAct1, MarqueeStrip, Act2DigitalHuman, ProcessCards, Act3FittingSpace and ClosingFooter.

## 3D canvas and View layout
`GarmentView` owns the one persistent R3F Canvas behind DOM. Two Drei `View` instances track the Act I garment and Act II human DOM viewports; one `View.Port` renders them. DOM controls and accessible text remain HTML.

The active renderer is `MorphSystem`: the garment and human `View`s each have a 50k-point variant (100k points total) and both consume the same morph progress source. The garment variant also renders the solid GLB; `SolidGarment` consumes the same progress so the solid surface dissolves in sync. Current measured geometry is 18,728 triangles for `garment.glb` and 19,602 for `body.glb`; keep each under 25k without a profiled exception.

Legacy files `FittingRoomCanvas`, `GarmentHumanMorph` and `GarmentModel` are not imported by the current `App` tree. They contain an older event-driven scene/camera implementation. Do not extend them or assume their `dfr:story-progress` event is wired into the active page.

## State ownership
- Selected color: `App` state; default `#3A3631` from `lib/palette.ts`.
- Morph progress/velocity: `useEditorialMotion` synchronizes Lenis + GSAP ScrollTrigger and writes normalized progress to `lib/scrollStore.ts`, outside React render state.
- Active scene camera: each `View` currently owns a `PerspectiveCamera`; the active `GarmentView` does not currently mount the legacy `StoryCamera` path.
- Upload and try-on: `useTryon`; preview URL lifecycle in `App`.
- Reduced motion: `useReducedMotion`.

Swatch color is passed through `GarmentView` to both `SolidGarment` and `MorphSystem`; the latter updates particle shader `uColor` and `uRimColor` uniforms. Any swatch path must preserve this shared ownership.

## Motion, cursor and loader
Native scroll is authoritative; Lenis + ScrollTrigger coordinate in `useEditorialMotion`. Text reveals use `data-reveal`. The custom cursor is a 24px rust ring with a 4px dot, `pointer-events: none`, and difference blending. Loader tracks Drei asset progress and unlocks scroll on exit. `useReducedMotion` is passed into the active scene to suppress motion, but the Canvas still mounts; a dedicated static-poster fallback is not implemented yet.

## Typography and palette
The current CSS imports Cormorant Garamond (editorial serif), DM Sans (body/UI), and Space Grotesk (display/labels) from Google Fonts. Typography/font-face declarations are centralized in `frontend/src/styles.css`; palette tokens are in `frontend/src/lib/palette.ts` and documented in [palette.md](palette.md).
