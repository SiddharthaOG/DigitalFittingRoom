import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { FittingRoomCanvas } from "./components/FittingRoomCanvas";
import "./styles.css";

gsap.registerPlugin(ScrollTrigger);

function MagneticCursor() {
  const cursorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!finePointer || reduced || !cursorRef.current) return;

    const cursor = cursorRef.current;
    const moveX = gsap.quickTo(cursor, "x", { duration: 0.42, ease: "power3" });
    const moveY = gsap.quickTo(cursor, "y", { duration: 0.42, ease: "power3" });
    const grow = gsap.quickTo(cursor, "scale", { duration: 0.35, ease: "power3" });
    const onMove = (event: PointerEvent) => {
      moveX(event.clientX);
      moveY(event.clientY);
    };
    const onEnter = (event: Event) => {
      if ((event.target as HTMLElement).closest("a, button, label")) grow(2.1);
    };
    const onLeave = () => grow(1);
    window.addEventListener("pointermove", onMove);
    document.addEventListener("pointerover", onEnter);
    document.addEventListener("pointerout", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerover", onEnter);
      document.removeEventListener("pointerout", onLeave);
    };
  }, []);

  return <div className="custom-cursor" ref={cursorRef} aria-hidden="true" />;
}

export default function App() {
  const rootRef = useRef<HTMLElement>(null);
  const heroVisualRef = useRef<HTMLDivElement>(null);
  const studioPreviewRef = useRef<HTMLDivElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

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
    const emitInitialProgress = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.dispatchEvent(new CustomEvent("dfr:story-progress", { detail: max > 0 ? window.scrollY / max : 0 }));
    };
    emitInitialProgress();
    window.addEventListener("resize", emitInitialProgress);
    return () => {
      window.removeEventListener("resize", emitInitialProgress);
      storyTrigger.kill();
      if (tick) gsap.ticker.remove(tick);
      lenis?.destroy();
    };
  }, []);
  useEffect(() => {
    if (!rootRef.current) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const context = gsap.context(() => {
      if (reduced) {
        gsap.set("[data-reveal]", { clearProps: "all" });
        return;
      }

      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((element) => {
        gsap.fromTo(
          element,
          { yPercent: 112, opacity: 0.35 },
          {
            yPercent: 0,
            opacity: 1,
            duration: 1.15,
            ease: "expo.out",
            scrollTrigger: {
              trigger: element,
              start: "top 88%",
              once: true,
            },
          },
        );
      });

      gsap.utils.toArray<HTMLElement>("[data-fade]").forEach((element) => {
        gsap.fromTo(
          element,
          { y: 32, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 1,
            ease: "power4.out",
            scrollTrigger: { trigger: element, start: "top 90%", once: true },
          },
        );
      });
    }, rootRef);

    document.fonts.ready.then(() => ScrollTrigger.refresh());
    return () => context.revert();
  }, []);

  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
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
  }, []);

  const scrollToStudio = () => {
    document.querySelector("#studio")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <main className="site-shell" ref={rootRef} id="top">
      <div className="story-canvas-layer"><FittingRoomCanvas heroVisualRef={heroVisualRef} studioPreviewRef={studioPreviewRef} /></div>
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
          <div className="hero-index"><span>01</span><i /> A NEW WAY TO SEE YOURSELF</div>
        </div>

        <div className="hero-visual" ref={heroVisualRef}>
          <div className="visual-topline"><span>OBJECT STUDY — 001</span><span>FORM / FABRIC / FEEL</span></div>

          <div className="visual-caption">
            <div><span className="caption-label">THE EVERYDAY TEE</span><strong>Form follows feeling.</strong></div>
            <span className="caption-index">01 — 04</span>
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
        <div className="editorial-image">
          <img src="/editorial/tshirt-hanger.webp" alt="Three-dimensional studio study of a softly draped white cotton T-shirt on a wooden hanger" loading="lazy" />
          <div className="image-stamp"><span>FABRIC STUDY</span><strong>01</strong><span>100% FORM</span></div>
          <p className="image-note">A garment is never just a flat image.</p>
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
            <div className="studio-preview" ref={studioPreviewRef}>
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
