import { useEffect, useRef } from "react";
import gsap from "gsap";

export function CustomCursor() {
  const cursorRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const cursor = cursorRef.current;
    const label = labelRef.current;
    if (!cursor || !label) return;
    gsap.set(cursor, { x: -100, y: -100, xPercent: -50, yPercent: -50 });
    if (!window.matchMedia("(pointer: fine)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const dot = cursor.querySelector<HTMLElement>(".cursor-dot");
    const moveX = gsap.quickTo(cursor, "x", { duration: 0.18, ease: "power3.out" });
    const moveY = gsap.quickTo(cursor, "y", { duration: 0.18, ease: "power3.out" });
    const width = gsap.quickTo(cursor, "width", { duration: 0.35, ease: "expo.out" });
    const height = gsap.quickTo(cursor, "height", { duration: 0.35, ease: "expo.out" });

    const move = (event: PointerEvent) => { moveX(event.clientX); moveY(event.clientY); };
    const over = (event: PointerEvent) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>("[data-cursor-label]");
      const nextLabel = target?.dataset.cursorLabel;
      if (nextLabel) {
        label.textContent = nextLabel;
        cursor.classList.add("is-labeled");
        width(Math.max(96, nextLabel.length * 6.4 + 28));
        height(38);
        gsap.to(dot, { opacity: 0, duration: 0.15, overwrite: true });
      } else {
        cursor.classList.remove("is-labeled");
        width(24);
        height(24);
        gsap.to(dot, { opacity: 1, duration: 0.15, overwrite: true });
      }
    };

    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerover", over, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerover", over);
      gsap.killTweensOf([cursor, dot]);
    };
  }, []);

  return (
    <div ref={cursorRef} className="custom-cursor" aria-hidden="true">
      <span className="cursor-dot" />
      <span ref={labelRef} className="cursor-label">INSPECT FABRIC</span>
    </div>
  );
}
