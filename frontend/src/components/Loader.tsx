import { useEffect, useRef } from "react";
import { useGLTF, useProgress } from "@react-three/drei";
import gsap from "gsap";

useGLTF.preload("/models/garment.glb");
useGLTF.preload("/models/body.glb");

export function Loader({ onComplete }: { onComplete: () => void }) {
  const { progress } = useProgress();
  const loaderRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const numberRef = useRef<HTMLElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);
  const onCompleteRef = useRef(onComplete);
  const startedAt = useRef(performance.now());
  const displayedProgress = useRef({ value: 0 });
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  useEffect(() => {
    const number = numberRef.current;
    if (!number) return;
    const tween = gsap.to(displayedProgress.current, {
      value: progress,
      duration: 0.55,
      ease: "power2.out",
      onUpdate: () => {
        number.textContent = String(Math.min(100, Math.floor(displayedProgress.current.value))).padStart(2, "0");
      },
    });
    return () => { tween.kill(); };
  }, [progress]);

  useEffect(() => {
    const content = contentRef.current;
    const number = numberRef.current;
    const line = lineRef.current;
    if (!content || !number || !line || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const contentX = gsap.quickTo(content, "x", { duration: 0.8, ease: "power3.out" });
    const contentY = gsap.quickTo(content, "y", { duration: 0.8, ease: "power3.out" });
    const numberX = gsap.quickTo(number, "x", { duration: 0.65, ease: "power3.out" });
    const numberY = gsap.quickTo(number, "y", { duration: 0.65, ease: "power3.out" });
    const move = (event: PointerEvent) => {
      const x = event.clientX / window.innerWidth - 0.5;
      const y = event.clientY / window.innerHeight - 0.5;
      contentX(x * 10);
      contentY(y * 8);
      numberX(x * 24);
      numberY(y * 16);
    };

    gsap.set(line, { transformOrigin: "center" });
    const breathing = gsap.fromTo(line, { scaleX: 0.18, opacity: 0.35 }, {
      scaleX: 1,
      opacity: 1,
      duration: 1.35,
      repeat: -1,
      yoyo: true,
      ease: "sine.inOut",
    });
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      breathing.kill();
      gsap.killTweensOf([content, number]);
    };
  }, []);

  useEffect(() => {
    const loader = loaderRef.current;
    if (progress < 100 || !loader) return;

    let timeline: gsap.core.Timeline | null = null;
    const minimumIdleTime = 1_500;
    const delay = Math.max(0, minimumIdleTime - (performance.now() - startedAt.current));
    const timeout = window.setTimeout(() => {
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      timeline = gsap.timeline({ onComplete: () => onCompleteRef.current() });
      timeline.to(loader, reducedMotion
        ? { opacity: 0, ease: "none", duration: 0.15 }
        : { y: "-100%", ease: "expo.inOut", duration: 1.15 });
    }, delay);

    return () => {
      window.clearTimeout(timeout);
      timeline?.kill();
    };
  }, [progress]);

  return (
    <div ref={loaderRef} className="monument-loader" role="status" aria-live="polite" aria-label={`Preparing the experience: ${Math.floor(progress)}%`}>
      <span className="monument-loader__corner monument-loader__corner--top">AXIAL TECHNOLOGIES / DIGITAL FITTING ROOM</span>
      <div className="monument-loader__content" ref={contentRef}>
        <span className="monument-loader__label">AN EXPERIMENT IN FIT, FORM &amp; FEELING</span>
        <strong ref={numberRef} className="monument-loader__counter" aria-hidden="true">00</strong>
        <span className="monument-loader__label">PREPARING THE EXPERIENCE</span>
        <span ref={lineRef} className="monument-loader__line" aria-hidden="true" />
      </div>
      <span className="monument-loader__corner monument-loader__corner--bottom">AXIAL TECHNOLOGIES <span>©</span> HACKWITHFASHION 2026</span>
    </div>
  );
}
