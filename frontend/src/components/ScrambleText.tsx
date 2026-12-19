import { useEffect, useRef } from "react";
import gsap from "gsap";
import { useReducedMotion } from "../hooks/useReducedMotion";

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export function ScrambleText({ text, className = "", auto = false }: {
  text: string;
  className?: string;
  auto?: boolean;
}) {
  const textRef = useRef<HTMLSpanElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const element = textRef.current;
    if (!element) return;
    element.textContent = text;
    if (reducedMotion) return;

    const trigger = element.closest("a, button, [data-scramble-trigger]") ?? element;
    let tween: gsap.core.Tween | null = null;
    const run = () => {
      tween?.kill();
      const state = { resolved: 0 };
      tween = gsap.to(state, {
        resolved: text.length,
        duration: Math.min(0.9, 0.3 + text.length * 0.018),
        ease: "power2.out",
        onUpdate: () => {
          const resolved = Math.floor(state.resolved);
          element.textContent = Array.from(text, (character, index) => {
            if (character === " " || index < resolved) return character;
            if (!/[A-Z0-9]/i.test(character)) return character;
            return GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
          }).join("");
        },
        onComplete: () => { element.textContent = text; },
      });
    };

    trigger.addEventListener("pointerenter", run);
    trigger.addEventListener("focus", run);
    const delayed = auto ? gsap.delayedCall(0.16, run) : null;
    return () => {
      trigger.removeEventListener("pointerenter", run);
      trigger.removeEventListener("focus", run);
      delayed?.kill();
      tween?.kill();
      element.textContent = text;
    };
  }, [auto, reducedMotion, text]);

  return <span ref={textRef} className={`scramble-label ${className}`.trim()} aria-label={text}>{text}</span>;
}
