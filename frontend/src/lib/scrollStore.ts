/**
 * Transient scroll values live outside React so a wheel event never triggers a
 * component render. Every 3D view reads the same reversible morph progress.
 */
export const scrollStore = {
  morphProgress: 0,
  velocity: 0,
};

export function setMorphProgress(progress: number, velocity = scrollStore.velocity) {
  scrollStore.morphProgress = Math.min(1, Math.max(0, progress));
  scrollStore.velocity = velocity;
}

export function resetScrollStore() {
  scrollStore.morphProgress = 0;
  scrollStore.velocity = 0;
}
