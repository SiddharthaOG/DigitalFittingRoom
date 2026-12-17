let activeLocks = 0;
let previousBodyOverflow = "";

function broadcastLockState() {
  window.dispatchEvent(new CustomEvent<boolean>("dfr:scroll-lock", { detail: activeLocks > 0 }));
}

/** Reference-counted so closing one overlay cannot unlock another open overlay. */
export function acquireScrollLock(): () => void {
  if (activeLocks === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.classList.add("is-scroll-locked");
  }
  activeLocks += 1;
  broadcastLockState();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeLocks = Math.max(0, activeLocks - 1);
    if (activeLocks === 0) {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.classList.remove("is-scroll-locked");
    }
    broadcastLockState();
  };
}
