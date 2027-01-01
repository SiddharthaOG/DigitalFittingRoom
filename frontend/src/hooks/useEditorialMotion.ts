import { useEffect, useRef, type RefObject } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { resetScrollStore, setMorphProgress } from "../lib/scrollStore";

gsap.registerPlugin(ScrollTrigger, SplitText);

type MotionRefs = {
  root: RefObject<HTMLElement | null>;
  heroViewport: RefObject<HTMLDivElement | null>;
  bodyViewport: RefObject<HTMLDivElement | null>;
};

export function useEditorialMotion({ root, heroViewport, bodyViewport }: MotionRefs, loaderVisible: boolean, reducedMotion: boolean) {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    const lenis = reducedMotion ? null : new Lenis({
      lerp: 0.085,
      smoothWheel: true,
      syncTouch: false,
      wheelMultiplier: 0.9,
    });
    lenisRef.current = lenis;
    const tick = lenis ? (time: number) => lenis.raf(time * 1000) : null;

    // GSAP exposes lagSmoothing as a setter only. The application otherwise
    // leaves its documented defaults untouched, so restore those exact values.
    const previousLagSmoothing = { threshold: 500, adjustedLag: 33 } as const;
    if (lenis && tick) {
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }

    const hero = heroViewport.current;
    const body = bodyViewport.current;
    const morphTrigger = hero && body ? ScrollTrigger.create({
      trigger: hero,
      endTrigger: body,
      start: "bottom 68%",
      end: "top 32%",
      scrub: reducedMotion ? false : 0.2,
      onUpdate: (self) => setMorphProgress(self.progress, self.getVelocity()),
      onRefresh: (self) => setMorphProgress(self.progress, 0),
    }) : null;

    const refresh = () => ScrollTrigger.refresh();
    document.fonts.ready.then(refresh).catch(() => undefined);
    window.addEventListener("load", refresh, { once: true });

    return () => {
      window.removeEventListener("load", refresh);
      morphTrigger?.kill();
      if (tick) {
        gsap.ticker.remove(tick);
        gsap.ticker.lagSmoothing(previousLagSmoothing.threshold, previousLagSmoothing.adjustedLag);
      }
      lenis?.destroy();
      lenisRef.current = null;
      resetScrollStore();
    };
  }, [bodyViewport, heroViewport, reducedMotion]);

  useEffect(() => {
    const onScrollLock = (event: Event) => {
      const locked = (event as CustomEvent<boolean>).detail;
      if (locked) lenisRef.current?.stop();
      else if (!loaderVisible) lenisRef.current?.start();
    };
    window.addEventListener("dfr:scroll-lock", onScrollLock);
    return () => window.removeEventListener("dfr:scroll-lock", onScrollLock);
  }, [loaderVisible]);

  useEffect(() => {
    const scrollToTarget = (selector: string, updateHistory: boolean) => {
      const target = document.querySelector<HTMLElement>(selector);
      if (!target) return;
      if (updateHistory && window.location.hash !== selector) {
        window.history.pushState(null, "", selector);
      }

      const mobile = window.matchMedia("(max-width: 700px)").matches;
      const offset = mobile ? -72 : -88;
      if (!reducedMotion && lenisRef.current) {
        lenisRef.current.resize();
        lenisRef.current.scrollTo(target, { offset, duration: 1.25 });
      } else {
        target.scrollIntoView({ behavior: "auto", block: "start" });
      }
    };

    const onNavigate = (event: Event) => {
      const selector = (event as CustomEvent<string>).detail;
      scrollToTarget(selector, true);
    };
    const onPopState = () => {
      let selector = window.location.hash;
      if (!selector) {
        if (!reducedMotion && lenisRef.current) lenisRef.current.scrollTo(0, { duration: 1.25 });
        else window.scrollTo({ top: 0, behavior: "auto" });
        return;
      }
      try {
        selector = decodeURIComponent(selector);
      } catch {
        // Keep the original hash if it contains malformed percent encoding.
      }
      scrollToTarget(selector, false);
    };
    const onAnchorClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented
        || event.button !== 0
        || event.metaKey
        || event.ctrlKey
        || event.shiftKey
        || event.altKey
        || !(event.target instanceof Element)
      ) return;

      const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
      const url = new URL(anchor.href, window.location.href);
      if (
        url.origin !== window.location.origin
        || url.pathname !== window.location.pathname
        || url.search !== window.location.search
        || !url.hash
      ) return;

      event.preventDefault();
      let selector = url.hash;
      try {
        selector = decodeURIComponent(url.hash);
      } catch {
        // Keep the original hash if it contains malformed percent encoding.
      }
      scrollToTarget(selector, true);
    };

    window.addEventListener("dfr:navigate", onNavigate);
    window.addEventListener("popstate", onPopState);
    document.addEventListener("click", onAnchorClick);
    return () => {
      window.removeEventListener("dfr:navigate", onNavigate);
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("click", onAnchorClick);
    };
  }, [reducedMotion]);

  useEffect(() => {
    if (!root.current) return;
    if (loaderVisible) {
      document.documentElement.classList.add("is-loading");
      lenisRef.current?.stop();
    } else {
      document.documentElement.classList.remove("is-loading");
      lenisRef.current?.start();
      ScrollTrigger.refresh();
    }
    return () => document.documentElement.classList.remove("is-loading");
  }, [loaderVisible, root]);

  useEffect(() => {
    const scope = root.current;
    if (!scope || loaderVisible || reducedMotion) return;

    const splits: SplitText[] = [];
    const context = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((element) => {
        const split = new SplitText(element, { type: "lines", linesClass: "split-line", mask: "lines" });
        splits.push(split);
        gsap.fromTo(split.lines, { yPercent: 112, opacity: 0.15 }, {
          yPercent: 0,
          opacity: 1,
          duration: 1.15,
          ease: "expo.out",
          scrollTrigger: { trigger: element, start: "top 90%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>("[data-fade]").forEach((element) => {
        gsap.fromTo(element, { y: 24, opacity: 0 }, {
          y: 0,
          opacity: 1,
          duration: 1,
          ease: "power4.out",
          scrollTrigger: { trigger: element, start: "top 92%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>("[data-frame-reveal]").forEach((element) => {
        gsap.fromTo(element, { y: 36, scale: 0.975, opacity: 0 }, {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 1.25,
          ease: "expo.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: element, start: "top 88%", once: true },
        });
      });

      const cards = gsap.utils.toArray<HTMLElement>("[data-card-reveal]");
      if (cards.length) {
        gsap.fromTo(cards, { y: 54, opacity: 0 }, {
          y: 0,
          opacity: 1,
          duration: 1,
          stagger: 0.13,
          ease: "expo.out",
          scrollTrigger: { trigger: ".process-grid", start: "top 84%", once: true },
        });
      }
    }, scope);

    const refresh = () => ScrollTrigger.refresh();
    document.fonts.ready.then(refresh).catch(() => undefined);
    return () => {
      context.revert();
      splits.forEach((split) => split.revert());
    };
  }, [loaderVisible, reducedMotion, root]);

  useEffect(() => {
    if (reducedMotion || !window.matchMedia("(pointer: fine)").matches) return;
    const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-magnetic]"));
    const cleanups = targets.map((element) => {
      const moveX = gsap.quickTo(element, "x", { duration: 0.45, ease: "power3.out" });
      const moveY = gsap.quickTo(element, "y", { duration: 0.45, ease: "power3.out" });
      const move = (event: PointerEvent) => {
        const bounds = element.getBoundingClientRect();
        moveX((event.clientX - bounds.left - bounds.width / 2) * 0.1);
        moveY((event.clientY - bounds.top - bounds.height / 2) * 0.1);
      };
      const reset = () => { moveX(0); moveY(0); };
      element.addEventListener("pointermove", move, { passive: true });
      element.addEventListener("pointerleave", reset);
      return () => {
        element.removeEventListener("pointermove", move);
        element.removeEventListener("pointerleave", reset);
        gsap.killTweensOf(element);
      };
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [reducedMotion]);
}
