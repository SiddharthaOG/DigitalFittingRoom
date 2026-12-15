/**
 * Transient scroll values live outside React so a wheel event never triggers a
 * component render. Every 3D view reads the same reversible morph progress.
 */
export const scrollStore = {
  morphProgress: 0,
  velocity: 0,
};

export function setMorphProgress(progress: number, velocity = scrollStore.velocity) {
  // ScrollTrigger can briefly report a non-finite value during refresh/teardown.
  // Keep the last valid frame rather than poisoning the shared shader uniform.
  if (!Number.isFinite(progress)) return;
  scrollStore.morphProgress = Math.min(1, Math.max(0, progress));
  document.documentElement.dataset.dfrMorphProgress = String(scrollStore.morphProgress);
  if (Number.isFinite(velocity)) scrollStore.velocity = velocity;
  if (import.meta.env.DEV) {
    (window as Window & { __DFR_MORPH_PROGRESS?: number }).__DFR_MORPH_PROGRESS = scrollStore.morphProgress;
  }
}

export function resetScrollStore() {
  scrollStore.morphProgress = 0;
  scrollStore.velocity = 0;
  document.documentElement.dataset.dfrMorphProgress = "0";
  if (import.meta.env.DEV) {
    (window as Window & { __DFR_MORPH_PROGRESS?: number }).__DFR_MORPH_PROGRESS = 0;
  }
}
