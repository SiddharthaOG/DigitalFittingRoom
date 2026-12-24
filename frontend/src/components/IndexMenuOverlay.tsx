import { useCallback, useEffect, useRef } from "react";
import gsap from "gsap";
import { SOCIAL_LINKS } from "../config/social";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { acquireScrollLock } from "../lib/scrollLock";
import { ScrambleText } from "./ScrambleText";

const PANEL_OPEN = "polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)";
const PANEL_CLOSED_LEFT = "polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)";
const PANEL_CLOSED_RIGHT = "polygon(100% 0%, 100% 0%, 100% 100%, 100% 100%)";

const MENU_ITEMS = [
  { label: "THE APPROACH", href: "#approach", internal: true },
  { label: "HOW IT WORKS", href: "#how-it-works", internal: true },
  { label: "THE STUDIO", href: "#studio", internal: true },
  { label: "LINKEDIN", href: SOCIAL_LINKS.linkedin.href, external: true },
  { label: "GITHUB", href: SOCIAL_LINKS.github.href, external: true },
  { label: "CONTACT", href: SOCIAL_LINKS.contact.href },
] as const;

export function IndexMenuOverlay({ onClose }: { onClose: () => void }) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const geometryRef = useRef<HTMLDivElement>(null);
  const geometryDriftRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeTimelineRef = useRef<gsap.core.Timeline | null>(null);
  const closeFallbackRef = useRef<number | null>(null);
  const closeFinishedRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const pendingHrefRef = useRef<string | null>(null);
  const closingRef = useRef(false);
  const reducedMotion = useReducedMotion();
  onCloseRef.current = onClose;

  const close = useCallback((href?: string) => {
    if (closingRef.current) return;
    closingRef.current = true;
    pendingHrefRef.current = href ?? null;

    closeFinishedRef.current = false;
    const finish = () => {
      if (closeFinishedRef.current) return;
      closeFinishedRef.current = true;
      if (closeFallbackRef.current !== null) {
        window.clearTimeout(closeFallbackRef.current);
        closeFallbackRef.current = null;
      }
      const pendingHref = pendingHrefRef.current;
      if (pendingHref) {
        let removeLockListener: (() => void) | null = null;
        const dispatchNavigation = () => {
          removeLockListener?.();
          removeLockListener = null;
          // Let the Lenis lock listener resume the instance before scrolling.
          window.requestAnimationFrame(() => {
            window.dispatchEvent(new CustomEvent<string>("dfr:navigate", { detail: pendingHref }));
          });
        };

        if (document.documentElement.classList.contains("is-scroll-locked")) {
          const onLockChange = (event: Event) => {
            if ((event as CustomEvent<boolean>).detail) return;
            dispatchNavigation();
          };
          window.addEventListener("dfr:scroll-lock", onLockChange);
          removeLockListener = () => window.removeEventListener("dfr:scroll-lock", onLockChange);
        } else {
          dispatchNavigation();
        }
      }
      onCloseRef.current();
    };

    const overlay = overlayRef.current;
    const panel = panelRef.current;
    const sidebar = sidebarRef.current;
    if (!overlay || !panel || !sidebar || reducedMotion) {
      finish();
      return;
    }

    const labels = overlay.querySelectorAll(".index-menu__row-label-wrap");
    // Keep the close action reliable if a backgrounded tab throttles GSAP's ticker.
    closeFallbackRef.current = window.setTimeout(finish, 1_200);
    closeTimelineRef.current = gsap.timeline({ onComplete: finish })
      .to(labels, { yPercent: -110, opacity: 0, duration: 0.35, stagger: 0.025, ease: "power2.in" }, 0)
      .to(panel, { clipPath: PANEL_CLOSED_RIGHT, duration: 0.72, ease: "expo.inOut" }, 0.12)
      .to(sidebar, { xPercent: -100, duration: 0.62, ease: "expo.inOut" }, 0.12)
      .to(overlay, { autoAlpha: 0, duration: 0.2, ease: "none" }, 0.68);
  }, [reducedMotion]);

  useEffect(() => acquireScrollLock(), []);

  useEffect(() => {
    const overlay = overlayRef.current;
    const sidebar = sidebarRef.current;
    const panel = panelRef.current;
    const geometry = geometryRef.current;
    const geometryDrift = geometryDriftRef.current;
    if (!overlay || !sidebar || !panel || !geometry || !geometryDrift) return;

    gsap.set(overlay, { autoAlpha: 1 });
    const labels = overlay.querySelectorAll(".index-menu__row-label-wrap");
    const detailItems = overlay.querySelectorAll(".index-menu__header, .index-menu__social, .index-menu__micro");
    if (reducedMotion) {
      gsap.set([panel, sidebar], { clearProps: "clipPath,transform" });
      gsap.set(labels, { yPercent: 0, opacity: 1 });
      gsap.set(detailItems, { yPercent: 0, opacity: 1 });
      return;
    }
    const context = gsap.context(() => {
      gsap.timeline()
        .fromTo(panel, { clipPath: PANEL_CLOSED_LEFT }, { clipPath: PANEL_OPEN, duration: 0.85, ease: "expo.inOut" }, 0)
        .fromTo(sidebar, { xPercent: -100 }, { xPercent: 0, duration: 0.75, ease: "expo.inOut" }, 0)
        .fromTo(labels, { yPercent: 115, opacity: 0 }, {
          yPercent: 0,
          opacity: 1,
          duration: 0.8,
          stagger: 0.065,
          ease: "expo.out",
        }, 0.38)
        .fromTo(detailItems, { opacity: 0 }, { opacity: 1, duration: 0.55, stagger: 0.06, ease: "power2.out" }, 0.55);

      gsap.to(geometryDrift, {
        x: 32,
        y: -18,
        duration: 6,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
    }, overlay);

    const geometryX = gsap.quickTo(geometry, "x", { duration: 1, ease: "power3.out" });
    const geometryY = gsap.quickTo(geometry, "y", { duration: 1, ease: "power3.out" });
    const move = (event: PointerEvent) => {
      geometryX((event.clientX / window.innerWidth - 0.5) * -24);
      geometryY((event.clientY / window.innerHeight - 0.5) * -18);
    };
    panel.addEventListener("pointermove", move, { passive: true });

    return () => {
      panel.removeEventListener("pointermove", move);
      context.revert();
      gsap.killTweensOf(geometry);
    };
  }, [reducedMotion]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab" || !overlayRef.current) return;
      const focusable = Array.from(overlayRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", keydown);
      if (closeFallbackRef.current !== null) {
        window.clearTimeout(closeFallbackRef.current);
        closeFallbackRef.current = null;
      }
      closeTimelineRef.current?.kill();
      previousFocus?.focus();
    };
  }, [close]);

  return (
    <div ref={overlayRef} className="index-menu" role="dialog" aria-modal="true" aria-label="Digital Fitting Room index">
      <aside ref={sidebarRef} className="index-menu__sidebar">
        <strong><ScrambleText text="AXIAL" auto /></strong>
        <button
          ref={closeButtonRef}
          type="button"
          className="index-menu__close"
          aria-label="Close index menu"
          data-cursor-label="CLOSE INDEX"
          onClick={() => close()}
        >
          ✕
        </button>
        <small>DIGITAL FITTING ROOM · 2026</small>
      </aside>

      <div ref={panelRef} className="index-menu__panel">
        <div className="index-menu__wash" aria-hidden="true" />
        <div ref={geometryRef} className="index-menu__geometry" aria-hidden="true">
          <div ref={geometryDriftRef} className="index-menu__geometry-drift">
            <svg viewBox="0 0 1200 900" preserveAspectRatio="xMidYMid slice">
              <defs>
                <pattern id="menu-chevrons" width="96" height="96" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
                  <path d="M -48 0 L 0 48 L 48 0 M 0 48 L 48 96 L 96 48 M 48 0 L 96 48 L 144 0" />
                </pattern>
              </defs>
              <rect width="1200" height="900" fill="url(#menu-chevrons)" />
            </svg>
          </div>
        </div>

        <header className="index-menu__header" data-scramble-trigger>
          <span><ScrambleText text="DIGITAL FITTING ROOM / INDEX" auto /></span>
          <span><ScrambleText text="AXIAL TECHNOLOGIES" auto /></span>
        </header>

        <nav className="index-menu__nav" aria-label="Index navigation">
          {MENU_ITEMS.map((item, index) => (
            <a
              key={item.label}
              className="index-menu__row"
              href={item.href}
              target={"external" in item && item.external ? "_blank" : undefined}
              rel={"external" in item && item.external ? "noopener noreferrer" : undefined}
              onClick={(event) => {
                if ("internal" in item && item.internal) {
                  event.preventDefault();
                  close(item.href);
                }
              }}
            >
              <span className="index-menu__row-number">0{index + 1}</span>
              <span className="index-menu__row-mask">
                <span className="index-menu__row-label-wrap">
                  <span className="index-menu__row-arrow" aria-hidden="true">→</span>
                  <span className="index-menu__row-label">{item.label}</span>
                </span>
              </span>
            </a>
          ))}
        </nav>

        <div className="index-menu__social">
          {[SOCIAL_LINKS.linkedin, SOCIAL_LINKS.github].map((link) => (
            <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>
          ))}
        </div>
        <span className="index-menu__micro"><ScrambleText text="FORM / FABRIC / FEELING" auto /></span>
      </div>
    </div>
  );
}
