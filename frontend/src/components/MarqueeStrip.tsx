import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

const WORDS = ["MAKE IT VISIBLE", "FIT IS PERSONAL", "FORM MEETS FEELING", "SEE IT ON YOU"] as const;

function MarqueeGroup() {
  return (
    <div className="marquee-group">
      {WORDS.map((word) => <span key={word}>{word}<i aria-hidden="true">✳</i></span>)}
    </div>
  );
}

export function MarqueeStrip() {
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const loop = gsap.to(track, { xPercent: -50, duration: 30, repeat: -1, ease: "none" });
    let settle: gsap.core.Tween | undefined;
    const trigger = ScrollTrigger.create({
      onUpdate: (self) => {
        const speed = Math.min(4.5, 1 + Math.abs(self.getVelocity()) / 1500);
        loop.timeScale(speed);
        settle?.kill();
        settle = gsap.to(loop, { timeScale: 1, duration: 0.8, delay: 0.12, ease: "power2.out" });
      },
    });

    return () => {
      trigger.kill();
      settle?.kill();
      loop.kill();
    };
  }, []);

  return (
    <div className="marquee-band" aria-label="Make it visible. Fit is personal.">
      <div className="marquee-track" ref={trackRef} aria-hidden="true">
        <MarqueeGroup />
        <MarqueeGroup />
      </div>
    </div>
  );
}
