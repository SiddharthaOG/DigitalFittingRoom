# Frontend 3D Skill

- Read `GarmentView`, `MorphSystem`, `SolidGarment`, `morphShaders`, `morphGeometry` and `scrollStore` before editing. `FittingRoomCanvas`, `GarmentHumanMorph` and `GarmentModel` are legacy/unreferenced by the active `App`; do not extend the old event-driven scene by mistake.
- Keep one persistent React Three Fiber `Canvas` behind DOM. Track the garment and human DOM viewports with Drei `<View>`; render through one `<View.Port />`. DOM controls and accessible text stay outside WebGL.
- The active scene intentionally has two 50,000-point `MorphSystem` variants (garment and human) in separate `View`s; both consume the same canonical reversible progress in `scrollStore`. That is the current 100k-point ceiling. Do not add a third particle system or another Canvas to achieve the same transition.
- Measured active GLB geometry: `garment.glb` = 18,728 triangles; `body.glb` = 19,602 triangles. Keep each asset at or below 25k triangles unless profiling justifies a documented exception.
- Swatches must update the solid garment material and both particle shader `uColor` / `uRimColor` uniforms from the same App-owned color state.
- Keep model loading inside the existing Suspense/error-boundary fallback. Honor `prefers-reduced-motion`; don't animate camera/particles when reduced motion is requested.
- Performance targets: desktop DPR at or below 1.6; mobile at or below 1.25. The current Canvas cap is 1.6; verify/adapt a lower mobile cap before claiming that mobile budget is enforced. Avoid per-frame React state, allocations in `useFrame`, unnecessary shadows/postprocessing, and increased mesh triangle counts without profiling.
- Reuse uniforms, vectors, geometry samples and materials. Dispose cloned materials/geometries/listeners on unmount. Profile combined draw calls and both particle variants before changing the scene.
