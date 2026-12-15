# Frontend 3D Skill

- Read `GarmentView`, `MorphSystem`, `SolidGarment`, `morphShaders`, `morphGeometry` and `scrollStore` before editing. `FittingRoomCanvas`, `GarmentHumanMorph` and `GarmentModel` are legacy/unreferenced by the active `App`; do not extend the old event-driven scene by mistake.
- Keep one persistent React Three Fiber `Canvas` behind DOM. Track the garment and human DOM viewports with Drei `<View>`; render through one `<View.Port />`. DOM controls and accessible text stay outside WebGL.
- There is one canonical reversible morph progress source in `scrollStore`. The current particle morph uses 50,000 sampled points. Never add a second particle system or another Canvas to achieve the same transition.
- Swatches must update the solid garment material and particle shader `uColor` / `uRimColor` uniforms from the same App-owned color state.
- Keep model loading inside the existing Suspense/error-boundary fallback. Honor `prefers-reduced-motion`; don't animate camera/particles when reduced motion is requested.
- Performance targets: preserve the 50k point ceiling; desktop DPR at or below 1.6 and mobile at or below 1.25; avoid per-frame React state, allocations in `useFrame`, unnecessary shadows/postprocessing, and increased mesh triangle counts without profiling. The current Canvas cap is 1.6; verify/adapt a lower mobile cap before claiming that mobile budget is enforced.
- Inspect GLB triangle counts before changing assets and record measured counts in the PR. Reuse uniforms, vectors, geometry samples and materials. Dispose cloned materials/geometries/listeners on unmount. Profile before adding more draw calls.
