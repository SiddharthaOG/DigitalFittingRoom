import { useEffect, useRef } from "react";
import { useGLTF, useProgress } from "@react-three/drei";
import gsap from "gsap";
import { KineticTextRing } from "./KineticTextRing";
import { ScrambleText } from "./ScrambleText";

useGLTF.preload("/models/garment.glb");
useGLTF.preload("/models/body.glb");

const TICKER_LABELS = [
  "PREPARING THE EXPERIENCE",
  "FORM FOLLOWS FEELING",
  "FIT IS PERSONAL",
] as const;

const LOADER_WAVE_START = "polygon(0% 0%, 100% 0%, 100% 100%, 75% 100%, 50% 100%, 25% 100%, 0% 100%)";
const LOADER_WAVE_END = "polygon(0% -120%, 100% -120%, 100% -12%, 75% -2%, 50% -18%, 25% -5%, 0% -15%)";

export function Loader({ onComplete }: { onComplete: () => void }) {
  const { progress, errors } = useProgress();
  const hasLoadError = errors.length > 0;
  const loaderRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const numberRef = useRef<HTMLElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);
  const geometryRef = useRef<HTMLDivElement>(null);
  const geometryDriftRef = useRef<HTMLDivElement>(null);
  const tickerRef = useRef<HTMLDivElement>(null);
  const onCompleteRef = useRef(onComplete);
  const completedRef = useRef(false);
  const finishRef = useRef<() => void>(() => undefined);
  const startedAt = useRef(performance.now());
  const displayedProgress = useRef({ value: 0 });
  onCompleteRef.current = onComplete;
  finishRef.current = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  // Never let an asset manager or a stalled GSAP timeline keep the page locked.
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const maxWaitMs = reducedMotion ? 4_500 : 8_000;
    let forceComplete: number | null = null;
    const watchdog = window.setTimeout(() => {
      if (completedRef.current) return;
      const loader = loaderRef.current;
      if (!loader) {
        finishRef.current();
        return;
      }

      try {
        gsap.killTweensOf(loader);
        gsap.to(loader, {
          opacity: 0,
          duration: reducedMotion ? 0.12 : 0.18,
          overwrite: true,
          onComplete: () => finishRef.current(),
        });
      } catch {
        finishRef.current();
      }
      // This timer is deliberately independent of GSAP's ticker and RAF.
      forceComplete = window.setTimeout(() => finishRef.current(), 250);
    }, maxWaitMs);

    return () => {
      window.clearTimeout(watchdog);
      if (forceComplete !== null) window.clearTimeout(forceComplete);
    };
  }, []);

  useEffect(() => {
    const number = numberRef.current;
    const line = lineRef.current;
    if (!number || !line) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const renderProgress = () => {
      const value = Math.min(100, Math.max(0, displayedProgress.current.value));
      number.textContent = String(Math.floor(value)).padStart(2, "0");
      gsap.set(line, { scaleX: value / 100 });
    };

    if (reducedMotion) {
      displayedProgress.current.value = progress;
      renderProgress();
      return;
    }

    const tween = gsap.to(displayedProgress.current, {
      value: progress,
      duration: 0.55,
      ease: "power2.out",
      onUpdate: renderProgress,
    });
    return () => { tween.kill(); };
  }, [progress]);

  useEffect(() => {
    const content = contentRef.current;
    const number = numberRef.current;
    const line = lineRef.current;
    const geometry = geometryRef.current;
    const geometryDrift = geometryDriftRef.current;
    const ticker = tickerRef.current;
    if (!content || !number || !line || !geometry || !geometryDrift || !ticker) return;
    gsap.set(line, { transformOrigin: "left center", opacity: 0.72 });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set(line, { opacity: 0.9 });
      return;
    }

    const contentX = gsap.quickTo(content, "x", { duration: 0.8, ease: "power3.out" });
    const contentY = gsap.quickTo(content, "y", { duration: 0.8, ease: "power3.out" });
    const numberX = gsap.quickTo(number, "x", { duration: 0.65, ease: "power3.out" });
    const numberY = gsap.quickTo(number, "y", { duration: 0.65, ease: "power3.out" });
    const geometryX = gsap.quickTo(geometry, "x", { duration: 1.1, ease: "power3.out" });
    const geometryY = gsap.quickTo(geometry, "y", { duration: 1.1, ease: "power3.out" });
    const move = (event: PointerEvent) => {
      const x = event.clientX / window.innerWidth - 0.5;
      const y = event.clientY / window.innerHeight - 0.5;
      contentX(x * 10);
      contentY(y * 8);
      numberX(x * 24);
      numberY(y * 16);
      geometryX(x * -22);
      geometryY(y * -16);
    };

    gsap.set(line, { transformOrigin: "left center" });
    // Progress controls the hairline length; only its luminance breathes.
    const breathing = gsap.to(line, {
      opacity: 1,
      duration: 1.35,
      repeat: -1,
      yoyo: true,
      ease: "sine.inOut",
    });
    const drift = gsap.to(geometryDrift, {
      x: 34,
      y: -20,
      duration: 5.5,
      repeat: -1,
      yoyo: true,
      ease: "sine.inOut",
    });
    const tickerTimeline = gsap.timeline({ repeat: -1 })
      .to(ticker, { yPercent: -25, duration: 0.55, ease: "expo.inOut" }, 0.85)
      .to(ticker, { yPercent: -50, duration: 0.55, ease: "expo.inOut" }, "+=0.85")
      .to(ticker, { yPercent: -75, duration: 0.55, ease: "expo.inOut" }, "+=0.85")
      .to({}, { duration: 0.85 });

    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      breathing.kill();
      drift.kill();
      tickerTimeline.kill();
      gsap.killTweensOf([content, number, geometry]);
    };
  }, []);

  useEffect(() => {
    const loader = loaderRef.current;
    const content = contentRef.current;
    if ((progress < 100 && !hasLoadError) || !loader || !content || completedRef.current) return;

    let timeline: gsap.core.Timeline | null = null;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const minimumIdleTime = reducedMotion || hasLoadError ? 300 : 1_250;
    const delay = hasLoadError ? 0 : Math.max(0, minimumIdleTime - (performance.now() - startedAt.current));
    const timeout = window.setTimeout(() => {
      if (completedRef.current) return;
      if (reducedMotion || hasLoadError) {
        try {
          timeline = gsap.timeline({ onComplete: () => finishRef.current() });
          timeline.to(loader, { opacity: 0, ease: "none", duration: 0.15 });
        } catch {
          finishRef.current();
        }
      } else {
        timeline = gsap.timeline({ onComplete: () => finishRef.current() });
        timeline
          .to(content, { y: -36, opacity: 0, duration: 0.42, ease: "power2.in" }, 0)
          .fromTo(loader, { clipPath: LOADER_WAVE_START }, {
            clipPath: LOADER_WAVE_END,
            duration: 1.55,
            ease: "expo.inOut",
          }, 0);
      }
    }, delay);

    return () => {
      window.clearTimeout(timeout);
      timeline?.kill();
    };
  }, [progress, hasLoadError]);

  return (
    <div
      ref={loaderRef}
      className="monument-loader"
      role="status"
      aria-live="polite"
      aria-label={`Preparing the experience: ${Math.floor(progress)}%`}
      style={{ clipPath: LOADER_WAVE_START }}
    >
      <aside className="monument-loader__sidebar" aria-hidden="true">
        <strong><ScrambleText text="AXIAL" auto /></strong>
        <span>DFR / 001</span>
        <small>FIT · FORM · FEELING</small>
      </aside>

      <div className="monument-loader__panel">
        <div className="monument-loader__wash" aria-hidden="true" />
        <div className="monument-loader__geometry" ref={geometryRef} aria-hidden="true">
          <div className="monument-loader__geometry-drift" ref={geometryDriftRef}>
            <svg viewBox="0 0 1200 900" preserveAspectRatio="xMidYMid slice">
              <defs>
                <pattern id="loader-chevrons" width="92" height="92" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
                  <path d="M -46 0 L 0 46 L 46 0 M 0 46 L 46 92 L 92 46 M 46 0 L 92 46 L 138 0" />
                </pattern>
              </defs>
              <rect width="1200" height="900" fill="url(#loader-chevrons)" />
            </svg>
          </div>
        </div>

        <span className="monument-loader__corner monument-loader__corner--top"><ScrambleText text="AXIAL TECHNOLOGIES / DIGITAL FITTING ROOM" auto /></span>
        <div className="monument-loader__content" ref={contentRef}>
          <span className="monument-loader__label"><ScrambleText text="AN EXPERIMENT IN FIT, FORM & FEELING" auto /></span>
          <strong ref={numberRef} className="monument-loader__counter" aria-hidden="true">00</strong>
          <div className="monument-loader__ring"><KineticTextRing /></div>
          <div className="monument-loader__ticker" aria-label={TICKER_LABELS.join(", ")}>
            <div className="monument-loader__ticker-track" ref={tickerRef} aria-hidden="true">
              {[...TICKER_LABELS, TICKER_LABELS[0]].map((label, index) => (
                <span key={`${label}-${index}`}><ScrambleText text={label} auto={index === 0} /></span>
              ))}
            </div>
          </div>
          <span ref={lineRef} className="monument-loader__line" aria-hidden="true" />
        </div>
        <span className="monument-loader__corner monument-loader__corner--bottom"><ScrambleText text="AXIAL TECHNOLOGIES © HACKWITHFASHION 2026" auto /></span>
        <span className="monument-loader__edition" aria-hidden="true">OBJECT / BODY / FIT</span>
      </div>
    </div>
  );
}
