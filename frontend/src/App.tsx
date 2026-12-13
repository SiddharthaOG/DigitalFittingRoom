import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { FittingRoomCanvas } from "./components/FittingRoomCanvas";
import { useProgress } from "@react-three/drei";
import "./styles.css";

gsap.registerPlugin(ScrollTrigger, SplitText);

function MagneticCursor() {
  const cursorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!finePointer || reduced || !cursorRef.current) return;

    const cursor = cursorRef.current;
    const label = cursor.querySelector<HTMLElement>(".cursor-label");
    gsap.set(cursor, { xPercent: -50, yPercent: -50 });
    const moveX = gsap.quickTo(cursor, "x", { duration: 0.42, ease: "power3.out" });
    const moveY = gsap.quickTo(cursor, "y", { duration: 0.42, ease: "power3.out" });
    const resizeWidth = gsap.quickTo(cursor, "width", { duration: 0.42, ease: "power3.out" });
    const resizeHeight = gsap.quickTo(cursor, "height", { duration: 0.42, ease: "power3.out" });
    const resize = (value: number) => { resizeWidth(value); resizeHeight(value); };
    const dot = cursor.querySelector<HTMLElement>(".cursor-dot");
    const onMove = (event: PointerEvent) => { moveX(event.clientX); moveY(event.clientY); };
    const onOver = (event: PointerEvent) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>("[data-cursor-label]");
      const action = (event.target as HTMLElement).closest("a, button, label");
      if (target?.dataset.cursorLabel) {
        if (label) label.textContent = target.dataset.cursorLabel;
        cursor.classList.add("is-labeled");
        resize(64);
        gsap.to(dot, { opacity: 0, duration: 0.18, overwrite: true });
      } else if (action) {
        if (label) label.textContent = "VIEW";
        cursor.classList.add("is-labeled");
        resize(64);
        gsap.to(dot, { opacity: 0, duration: 0.18, overwrite: true });
      } else {
        cursor.classList.remove("is-labeled");
        resize(24);
        gsap.to(dot, { opacity: 1, duration: 0.18, overwrite: true });
      }
    };
    window.addEventListener("pointermove", onMove);
    document.addEventListener("pointerover", onOver);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerover", onOver);
      gsap.killTweensOf(cursor);
    };
  }, []);

  return <div className="custom-cursor" ref={cursorRef} aria-hidden="true"><span className="cursor-dot" /><span className="cursor-label">INSPECT FABRIC</span></div>;
}


function ExperienceLoader({ onComplete }: { onComplete: () => void }) {
  const { progress } = useProgress();
  const overlayRef = useRef<HTMLDivElement>(null);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  const [counter, setCounter] = useState(0);

  useEffect(() => setCounter(Math.min(100, Math.round(progress))), [progress]);

  useEffect(() => {
    if (progress < 100 || !overlayRef.current) return;
    const timeline = gsap.timeline({
      delay: 2,
      onComplete: () => completeRef.current(),
    });
    timeline.to(overlayRef.current, {
      clipPath: "inset(0% 0% 100% 0%)",
      duration: 1.15,
      ease: "expo.inOut",
    });
    return () => { timeline.kill(); };
  }, [progress]);

  return <div className="experience-loader" ref={overlayRef} role="status" aria-live="polite" aria-label={`Loading experience ${counter}%`}>
    <span className="loader-kicker">DIGITAL FITTING ROOM / STUDIO 001</span>
    <strong className="loader-counter">00<span>?</span>{String(counter).padStart(3, "0")}</strong>
    <span className="loader-caption">PREPARING THE EXPERIENCE</span>
    <span className="loader-track"><i style={{ transform: `scaleX(${counter / 100})` }} /></span>
  </div>;
}

const SWATCHES = [
  { id: "bone", label: "Bone", garment: "#e8dfd2", a: "#F4F4F0", b: "#F4F4F0", hex: "#e8dfd2" },
  { id: "rust", label: "Rust", garment: "#8f3e36", a: "#ff8c7a", b: "#d4a373", hex: "#8f3e36" },
  { id: "black", label: "Black", garment: "#292827", a: "#d0cbc3", b: "#F4F4F0", hex: "#292827" },
] as const;

export default function App() {
  const rootRef = useRef<HTMLElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const [loaderVisible, setLoaderVisible] = useState(true);
  const heroVisualRef = useRef<HTMLDivElement>(null);
  const approachVisualRef = useRef<HTMLDivElement>(null);
  const swatchGroupRef = useRef<HTMLDivElement>(null);
  const [activeSwatch, setActiveSwatch] = useState<"bone" | "rust" | "black">("bone");
  const [activeChapter, setActiveChapter] = useState("top");
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!photo) {
      setPhotoUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lenis = reduced ? null : new Lenis({ lerp: 0.085, smoothWheel: true, syncTouch: false, wheelMultiplier: 0.9 });
    lenisRef.current = lenis;
    const tick = lenis ? (time: number) => lenis.raf(time * 1000) : null;
    if (lenis && tick) {
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }
    const storyTrigger = ScrollTrigger.create({
      trigger: document.documentElement,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) => window.dispatchEvent(new CustomEvent("dfr:story-progress", { detail: self.progress })),
    });
    const emitMorph = (progress: number) => {
      window.dispatchEvent(new CustomEvent("dfr:morph-progress", { detail: progress }));
      window.dispatchEvent(new CustomEvent("dfr:body-opacity", { detail: progress }));
    };
    const morphTrigger = ScrollTrigger.create({
      trigger: ".morph-viewport",
      start: "top 88%",
      end: "top 42%",
      onUpdate: (self) => emitMorph(self.progress),
      onRefresh: (self) => emitMorph(self.progress),
    });
    const garmentTrigger = ScrollTrigger.create({
      trigger: heroVisualRef.current,
      start: "top 24%",
      end: "bottom 48%",
      onUpdate: (self) => window.dispatchEvent(new CustomEvent("dfr:garment-opacity", { detail: 1 - self.progress })),
      onRefresh: (self) => window.dispatchEvent(new CustomEvent("dfr:garment-opacity", { detail: 1 - self.progress })),
    });
    const heroScale = gsap.to(heroVisualRef.current, { scale: 0.96, opacity: 0, ease: "none", scrollTrigger: { trigger: heroVisualRef.current, start: "top 24%", end: "bottom 48%", scrub: true } });
    const bodyScale = gsap.fromTo(approachVisualRef.current, { scale: 0.96, opacity: 0 }, { scale: 1, opacity: 1, ease: "none", scrollTrigger: { trigger: ".morph-viewport", start: "top 88%", end: "top 42%", scrub: true } });
    const emitInitialProgress = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.dispatchEvent(new CustomEvent("dfr:story-progress", { detail: max > 0 ? window.scrollY / max : 0 }));
    };
    emitInitialProgress();
    window.addEventListener("resize", emitInitialProgress);
    return () => {
      window.removeEventListener("resize", emitInitialProgress);
      storyTrigger.kill();
      morphTrigger.kill();
      garmentTrigger.kill();
      heroScale.scrollTrigger?.kill();
      bodyScale.scrollTrigger?.kill();
      heroScale.kill();
      bodyScale.kill();
      if (tick) gsap.ticker.remove(tick);
      lenis?.destroy();
      lenisRef.current = null;
    };
  }, [reducedMotion]);

  useEffect(() => {
    if (loaderVisible) lenisRef.current?.stop();
    else lenisRef.current?.start();
  }, [loaderVisible]);
  useEffect(() => {
    if (!rootRef.current) return;
    const splits: SplitText[] = [];
    const context = gsap.context(() => {
      if (reducedMotion) return;
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((element) => {
        const split = new SplitText(element, { type: "lines", linesClass: "split-line", mask: "lines" });
        splits.push(split);
        gsap.fromTo(split.lines, { yPercent: 112, opacity: 0.2 }, {
          yPercent: 0,
          opacity: 1,
          duration: 1.2,
          ease: "expo.out",
          stagger: 0.11,
          scrollTrigger: { trigger: element, start: "top 88%", once: true },
        });
      });
      gsap.utils.toArray<HTMLElement>("[data-fade]").forEach((element) => {
        gsap.fromTo(element, { y: 30, opacity: 0 }, {
          y: 0, opacity: 1, duration: 1, ease: "power4.out",
          scrollTrigger: { trigger: element, start: "top 90%", once: true },
        });
      });
    }, rootRef);
    document.fonts.ready.then(() => ScrollTrigger.refresh());
    return () => { context.revert(); splits.forEach((split) => split.revert()); };
  }, [reducedMotion]);

  useEffect(() => {
    const group = swatchGroupRef.current;
    if (!group || reducedMotion) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      gsap.fromTo(group.querySelectorAll("button"), { y: 12, opacity: 0 }, {
        y: 0, opacity: 1, duration: 0.65, stagger: 0.09, ease: "power3.out",
      });
      observer.disconnect();
    }, { threshold: 0.25 });
    observer.observe(group);
    return () => observer.disconnect();
  }, [reducedMotion]);

  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches || reducedMotion) return;
    const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-magnetic]"));
    const cleanup = targets.map((element) => {
      const moveX = gsap.quickTo(element, "x", { duration: 0.48, ease: "power3.out" });
      const moveY = gsap.quickTo(element, "y", { duration: 0.48, ease: "power3.out" });
      const onMove = (event: PointerEvent) => {
        const bounds = element.getBoundingClientRect();
        moveX((event.clientX - bounds.left - bounds.width / 2) * 0.12);
        moveY((event.clientY - bounds.top - bounds.height / 2) * 0.12);
      };
      const reset = () => { moveX(0); moveY(0); };
      element.addEventListener("pointermove", onMove);
      element.addEventListener("pointerleave", reset);
      return () => {
        element.removeEventListener("pointermove", onMove);
        element.removeEventListener("pointerleave", reset);
      };
    });
    return () => cleanup.forEach((dispose) => dispose());
  }, [reducedMotion]);

  const chooseSwatch = (id: "bone" | "rust" | "black") => {
    const swatch = SWATCHES.find((item) => item.id === id);
    if (!swatch) return;
    setActiveSwatch(id);
    window.dispatchEvent(new CustomEvent("dfr:palette", {
      detail: { garment: swatch.garment, a: swatch.a, b: swatch.b },
    }));
  };

  const scrollToStudio = () => {
    setActiveChapter("studio");
    document.querySelector("#studio")?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  };

  const navigateChapter = (id: "top" | "approach" | "studio") => {
    setActiveChapter(id);
    document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  };

  return (
    <main className="site-shell" ref={rootRef} id="top">
      {loaderVisible && <ExperienceLoader onComplete={() => setLoaderVisible(false)} />}
      <div className="story-canvas-layer">
        {reducedMotion
          ? <img className="reduced-motion-poster" src="/editorial/tshirt-hanger.webp" alt="" />
          : <FittingRoomCanvas heroVisualRef={heroVisualRef} approachVisualRef={approachVisualRef} />}
      </div>
      <MagneticCursor />
      <header className="site-nav">
        <a className="brand-lockup" href="#top" aria-label="Digital Fitting Room home">
          <span className="brand-symbol">D<span>F</span></span>
          <span className="brand-name">DIGITAL<br />FITTING ROOM</span>
        </a>
        <nav className="nav-links" aria-label="Main navigation">
          <a href="#approach">THE APPROACH</a>
          <a href="#process">HOW IT WORKS</a>
          <a href="#studio">THE STUDIO</a>
        </nav>
        <button className="nav-cta magnetic" onClick={scrollToStudio} data-magnetic>
          ENTER THE STUDIO <span aria-hidden="true">↗</span>
        </button>
      </header>

      <section className="hero-section" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> THE NEXT DIMENSION OF TRY-ON</p>
          <h1 id="hero-title">
            <span className="reveal-mask"><span data-reveal>Clothes</span></span>
            <span className="reveal-mask"><em data-reveal>in context.</em></span>
            <span className="reveal-mask"><span data-reveal>Confidence</span></span>
            <span className="reveal-mask"><span data-reveal>in every fit.</span></span>
          </h1>
          <p className="hero-description" data-fade>
            A more considered way to discover how a garment looks, moves and belongs to you — before it ever reaches your door.
          </p>
          <div className="hero-actions" data-fade>
            <button className="button-primary magnetic" onClick={scrollToStudio} data-magnetic>
              EXPLORE YOUR FIT <span aria-hidden="true">↗</span>
            </button>
            <a className="text-link" href="#approach">DISCOVER THE EXPERIENCE <span>↓</span></a>
          </div>
          <div className="experience-selector" data-fade aria-label="Explore the experience">
            <span className="selector-heading">CHOOSE YOUR PERSPECTIVE</span>
            <div className="selector-options">
              <button type="button" className={activeChapter === "top" ? "selector-option is-active" : "selector-option"} aria-pressed={activeChapter === "top"} onClick={() => navigateChapter("top")}><b>01</b><span>OBJECT</span><i>Garment study</i></button>
              <button type="button" className={activeChapter === "approach" ? "selector-option is-active" : "selector-option"} aria-pressed={activeChapter === "approach"} onClick={() => navigateChapter("approach")}><b>02</b><span>FORM</span><i>Digital human</i></button>
              <button type="button" className={activeChapter === "studio" ? "selector-option is-active" : "selector-option"} aria-pressed={activeChapter === "studio"} onClick={scrollToStudio}><b>03</b><span>FIT</span><i>Your studio</i></button>
            </div>
          </div>
          <div className="hero-index"><span>01</span><i /> A NEW WAY TO SEE YOURSELF</div>
        </div>

        <div className="hero-visual" ref={heroVisualRef}>
          <div className="visual-topline"><span>OBJECT STUDY — 001</span><span>FORM / FABRIC / FEEL</span></div>

          <div className="visual-stage" aria-hidden="true" />
          <div className="visual-caption">
            <div className="caption-copy">
              <span className="caption-label">THE EVERYDAY TEE</span>
              <strong>Form follows feeling.</strong>
              <div className="swatch-dock" ref={swatchGroupRef} aria-label="Choose garment colour">
                <span className="swatch-heading">COLOUR STUDY</span>
                {SWATCHES.map((swatch) => (
                  <button key={swatch.id} type="button" className={activeSwatch === swatch.id ? "swatch is-active" : "swatch"} style={{ backgroundColor: swatch.hex }} aria-label={swatch.label} aria-pressed={activeSwatch === swatch.id} onClick={() => chooseSwatch(swatch.id)} />
                ))}
              </div>
            </div>
            <span className="caption-index">01 &mdash; 04</span>
          </div>
          <div className="visual-side-note">A DIGITAL FITTING STUDY<br />EST. MMXXVI</div>
        </div>
        <div className="hero-bottomline"><span>SCROLL TO EXPERIENCE</span><span>DESIGNED TO BRING FIT CLOSER</span><span>↓</span></div>
      </section>

      <div className="marquee-band" aria-label="Fit is personal. Make it visible.">
        <div className="marquee-track">
          <span>FIT IS PERSONAL</span><i>✳</i><span>MAKE IT VISIBLE</span><i>✳</i><span>FIT IS PERSONAL</span><i>✳</i><span>MAKE IT VISIBLE</span><i>✳</i>
        </div>
      </div>

      <section className="approach-section" id="approach">
        <div className="section-meta"><span>02 / THE DIGITAL BODY</span><span>A NEW WAY TO SEE YOURSELF</span></div>
        <div className="approach-grid">
          <div className="approach-heading">
            <p className="eyebrow"><span className="eyebrow-line" /> ACT II — THE DIGITAL HUMAN</p>
            <h2><span className="reveal-mask"><span data-reveal>A form</span></span><span className="reveal-mask"><em data-reveal>of your own.</em></span></h2>
          </div>
          <div className="approach-copy" data-fade>
            <p className="large-copy">A digital body takes shape from thousands of points, turning an abstract size chart into a presence you can understand.</p>
            <p>As the garment recedes, a human silhouette gathers from a cloud of light. It is the bridge between the piece you choose and the person who wears it.</p>
            <a href="#process" className="underlined-link">THE BODY, IN A NEW LIGHT <span>↘</span></a>
          </div>
        </div>
        <div className="editorial-image morph-viewport" ref={approachVisualRef} data-cursor-label="Your Digital Twin">
          <div className="image-stamp"><span>ACT II / SURFACE STUDY</span><strong>02</strong><span>50,000 POINTS</span></div>
          <div className="twin-label"><span>YOUR DIGITAL TWIN</span><small>02 / SURFACE STUDY</small></div>
          <div className="morph-caption"><span>GARMENT → HUMAN</span><strong>One surface. A new form.</strong><span>SCROLL TO REASSEMBLE</span></div>
        </div>
      </section>

      <section className="process-section" id="process">
        <div className="section-meta"><span>02 / THE PROCESS</span><span>THREE STEPS. A CLEARER CHOICE.</span></div>
        <div className="process-intro">
          <h2><span className="reveal-mask"><span data-reveal>From possibility</span></span><span className="reveal-mask"><em data-reveal>to personal.</em></span></h2>
          <p data-fade>Less guesswork. More perspective. A fitting experience designed around the way you actually choose clothes.</p>
        </div>
        <div className="process-grid">
          <article className="process-card" data-fade>
            <div className="process-card-top"><span>01</span><span>DISCOVER</span></div>
            <div className="process-visual process-visual-one"><div className="mini-garment"><img src="/editorial/tshirt-front.webp" alt="" loading="lazy" /></div><span className="orbit orbit-one" /><span className="orbit orbit-two" /></div>
            <h3>Choose your piece.</h3>
            <p>Start with the garment you have in mind. Shape, fabric and detail matter.</p>
            <span className="process-foot">THE GARMENT COMES FIRST</span>
          </article>
          <article className="process-card" data-fade>
            <div className="process-card-top"><span>02</span><span>PERSONALISE</span></div>
            <div className="process-visual process-visual-two"><div className="portrait-frame"><span className="portrait-head" /><span className="portrait-body" /><span className="portrait-cross" /></div><span className="scan-line" /></div>
            <h3>Bring yourself in.</h3>
            <p>Add a photo to create a more personal view of the look you are considering.</p>
            <span className="process-foot">YOUR VIEW. YOUR CHOICE.</span>
          </article>
          <article className="process-card" data-fade>
            <div className="process-card-top"><span>03</span><span>EXPERIENCE</span></div>
            <div className="process-visual process-visual-three"><div className="fit-orbit"><span>FIT</span><i /><i /><i /></div><span className="fit-caption">A NEW PERSPECTIVE</span></div>
            <h3>See it differently.</h3>
            <p>Explore the result with a clearer sense of proportion, presence and possibility.</p>
            <span className="process-foot">MAKE THE DECISION YOURS</span>
          </article>
        </div>
      </section>

      <section className="studio-section" id="studio">
        <div className="section-meta"><span>03 / THE FIT</span><span>MAKE ROOM FOR YOU</span></div>
        <div className="studio-layout">
          <div className="studio-copy">
            <p className="eyebrow"><span className="eyebrow-line" /> ACT III — THE FIT</p>
            <h2><span className="reveal-mask"><span data-reveal>Make room</span></span><span className="reveal-mask"><em data-reveal>for you.</em></span></h2>
            <p className="studio-description">The digital form is ready for the next step: a garment-to-body fit preview. Photo upload remains local to this device; live fitting and Clothsy processing are not connected yet.</p>
            <label className="upload-button">
              <input type="file" accept="image/*" onChange={(event) => setPhoto(event.currentTarget.files?.[0] ?? null)} />
              <span>{photo ? "CHANGE YOUR PHOTO" : "ADD YOUR PHOTO"}</span><b>↗</b>
            </label>
            <p className="privacy-line"><span /> PRIVATE BY DESIGN — LOCAL PREVIEW ONLY</p>
          </div>
          <div className="studio-frame">
            <div className="studio-frame-head"><span>YOUR FITTING SPACE</span><span>PREVIEW / 001</span></div>
            <div className="studio-preview">
              {photoUrl ? <img src={photoUrl} alt="Your selected fitting preview" /> : <div className="studio-placeholder"><div className="placeholder-mark">DFR</div><span>YOUR PHOTO<br />WILL APPEAR HERE</span><i>+</i></div>}
            </div>
            <div className="studio-frame-foot"><span>{photo ? photo.name : "NO IMAGE SELECTED"}</span><span>{photo ? "READY TO PREVIEW" : "WAITING FOR YOU"}</span></div>
          </div>
        </div>
      </section>

      <section className="closing-section">
        <p className="eyebrow"><span className="eyebrow-line" /> THE FUTURE, FITTED TO YOU</p>
        <h2><span className="reveal-mask"><span data-reveal>See more.</span></span><span className="reveal-mask"><em data-reveal>Feel certain.</em></span></h2>
        <a href="#top" className="closing-link">BACK TO THE BEGINNING <span>↑</span></a>
        <div className="closing-orbit" aria-hidden="true"><span>DFR</span><i /><i /><i /></div>
      </section>

      <footer className="site-footer">
        <a className="brand-lockup footer-brand" href="#top"><span className="brand-symbol">D<span>F</span></span><span className="brand-name">DIGITAL<br />FITTING ROOM</span></a>
        <span>AN EXPERIMENT IN FIT, FORM & FEELING.</span>
        <span>HACKWITHFASHION 2026</span>
        <a href="#top" aria-label="Back to top">↑</a>
      </footer>
    </main>
  );
}
