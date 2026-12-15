import { useEffect, useRef } from "react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(SplitText);

const NAV_ITEMS = [
  { href: "#approach", label: "THE APPROACH" },
  { href: "#process", label: "HOW IT WORKS" },
  { href: "#studio", label: "THE STUDIO" },
] as const;

export function Brand({ footer = false }: { footer?: boolean }) {
  return (
    <a className={`brand-lockup${footer ? " footer-brand" : ""}`} href="#top" aria-label="Digital Fitting Room home">
      <span className="brand-symbol">D</span>
      <span className="brand-name">DIGITAL<br />FITTING ROOM</span>
    </a>
  );
}

export function Navbar() {
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const cleanups: Array<() => void> = [];
    const splits: SplitText[] = [];

    nav.querySelectorAll<HTMLAnchorElement>(".nav-links a").forEach((link) => {
      const rows = link.querySelectorAll<HTMLElement>(".nav-link__row");
      const split = new SplitText(rows, { type: "chars", charsClass: "nav-char" });
      splits.push(split);
      const chars = split.chars;

      const enter = () => gsap.to(chars, {
        yPercent: -100,
        duration: 0.55,
        stagger: 0.012,
        ease: "expo.out",
        overwrite: true,
      });
      const leave = () => gsap.to(chars, {
        yPercent: 0,
        duration: 0.45,
        stagger: 0.008,
        ease: "expo.out",
        overwrite: true,
      });

      link.addEventListener("pointerenter", enter);
      link.addEventListener("pointerleave", leave);
      link.addEventListener("focus", enter);
      link.addEventListener("blur", leave);
      cleanups.push(() => {
        link.removeEventListener("pointerenter", enter);
        link.removeEventListener("pointerleave", leave);
        link.removeEventListener("focus", enter);
        link.removeEventListener("blur", leave);
        gsap.killTweensOf(chars);
      });
    });

    return () => {
      cleanups.forEach((cleanup) => cleanup());
      splits.forEach((split) => split.revert());
    };
  }, []);

  return (
    <header className="site-nav" ref={navRef}>
      <Brand />
      <nav className="nav-links" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => (
          <a href={item.href} key={item.href}>
            <span className="nav-link__row">{item.label}</span>
            <span className="nav-link__row nav-link__row--clone" aria-hidden="true">{item.label}</span>
          </a>
        ))}
      </nav>
      <a className="nav-cta" href="#studio" data-magnetic>
        ENTER THE STUDIO <span aria-hidden="true">↗</span>
      </a>
    </header>
  );
}
