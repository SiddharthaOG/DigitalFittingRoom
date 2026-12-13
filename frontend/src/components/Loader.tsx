import { useEffect, useRef } from "react";
import { useGLTF, useProgress } from "@react-three/drei";
import gsap from "gsap";

useGLTF.preload("/models/garment.glb");
useGLTF.preload("/models/body.glb");
gsap.ticker.lagSmoothing(0);

type LoaderProps = {
  active?: boolean;
  onComplete: () => void;
};

export function Loader({ active = false, onComplete }: LoaderProps) {
  const { progress } = useProgress();
  const loaderRef = useRef<HTMLDivElement>(null);
  const numberRef = useRef<HTMLElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const counter = String(Math.min(100, Math.floor(progress))).padStart(2, "0");

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "auto";
    };
  }, []);

  useEffect(() => {
    const number = numberRef.current;
    const line = lineRef.current;
    if (!number || !line) return;

    const moveX = gsap.quickTo(number, "x", { duration: 0.6, ease: "power3.out" });
    const moveY = gsap.quickTo(number, "y", { duration: 0.6, ease: "power3.out" });
    const handleMouseMove = (event: MouseEvent) => {
      moveX((event.clientX / window.innerWidth - 0.5) * 28);
      moveY((event.clientY / window.innerHeight - 0.5) * 18);
    };

    gsap.set(line, { transformOrigin: "center" });
    const breathing = gsap.fromTo(line, { scaleX: 0.2 }, {
      scaleX: 1,
      duration: 1.35,
      repeat: -1,
      yoyo: true,
      ease: "sine.inOut",
    });

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      breathing.kill();
      gsap.killTweensOf(number);
    };
  }, []);

  useEffect(() => {
    const loader = loaderRef.current;
    if (progress !== 100 || active || !loader) return;

    let timeline: gsap.core.Timeline | null = null;
    const timeout = window.setTimeout(() => {
      timeline = gsap.timeline({
        onComplete: () => {
          document.body.style.overflow = "auto";
          onCompleteRef.current();
        },
      });
      timeline.to(loader, {
        y: "-100%",
        ease: "expo.inOut",
        duration: 1.2,
      });
    }, 1000);

    return () => {
      window.clearTimeout(timeout);
      timeline?.kill();
    };
  }, [active, progress]);

  return (
    <div
      ref={loaderRef}
      className="monument-loader"
      role="status"
      aria-live="polite"
      aria-label={`Preparing the experience: ${counter}%`}
    >
      <div className="monument-loader__content">
        <span className="monument-loader__label">DIGITAL FITTING ROOM / STUDIO 001</span>
        <strong ref={numberRef} className="monument-loader__counter" aria-hidden="true">
          {counter}
        </strong>
        <span className="monument-loader__label">PREPARING THE EXPERIENCE</span>
        <span ref={lineRef} className="monument-loader__line" aria-hidden="true" />
      </div>
    </div>
  );
}
