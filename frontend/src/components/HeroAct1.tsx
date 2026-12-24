import type { CSSProperties, RefObject } from "react";
import { SWATCHES } from "../lib/palette";
import { ScrambleText } from "./ScrambleText";

export function ColorStudy({ activeColor, onColorChange }: {
  activeColor: string;
  onColorChange: (color: string) => void;
}) {
  const selected = SWATCHES.find((swatch) => swatch.color === activeColor) ?? SWATCHES[2];

  return (
    <div className="swatch-dock" aria-label="Choose garment colour">
      <span className="swatch-heading">COLOUR STUDY</span>
      <div className="swatch-options">
        {SWATCHES.map((swatch) => {
          const isActive = activeColor === swatch.color;
          return (
            <button
              key={swatch.id}
              type="button"
              className={`swatch${isActive ? " is-active" : ""}`}
              style={{ "--swatch": swatch.color } as CSSProperties}
              aria-label={`${swatch.label} garment colour`}
              aria-pressed={isActive}
              title={swatch.label}
              data-cursor-label={`${swatch.label.toUpperCase()} / SELECT`}
              onClick={() => onColorChange(swatch.color)}
            />
          );
        })}
      </div>
      <span className="swatch-selection" aria-live="polite">{selected.label}</span>
    </div>
  );
}

type HeroAct1Props = {
  viewportRef: RefObject<HTMLDivElement | null>;
  activeColor: string;
  onColorChange: (color: string) => void;
};

export function HeroAct1({ viewportRef, activeColor, onColorChange }: HeroAct1Props) {
  return (
    <section className="hero-section" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="eyebrow" data-fade><span className="eyebrow-line" /> THE NEXT DIMENSION OF TRY-ON</p>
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
          <a className="button-primary" href="#studio" data-magnetic onClick={(event) => {
            event.preventDefault();
            window.dispatchEvent(new CustomEvent<string>("dfr:navigate", { detail: "#studio" }));
          }}>
            EXPLORE YOUR FIT <span aria-hidden="true">↗</span>
          </a>
          <a className="text-link" href="#approach" onClick={(event) => {
            event.preventDefault();
            window.dispatchEvent(new CustomEvent<string>("dfr:navigate", { detail: "#approach" }));
          }}>DISCOVER THE EXPERIENCE <span>↓</span></a>
        </div>
        <div className="hero-index" data-fade><span>01</span><i /> THE APPROACH / OBJECT TO BODY</div>
      </div>

      <div className="hero-visual" data-frame-reveal>
        <div className="visual-topline" data-scramble-trigger><span><ScrambleText text="OBJECT STUDY — 001" /></span><span><ScrambleText text="FORM / FABRIC / FEEL" /></span></div>
        <div
          className="visual-stage garment-viewport"
          ref={viewportRef}
          data-cursor-label="INSPECT FABRIC"
          aria-label="Interactive rotating garment study"
        >
          <span className="canvas-coordinate">Y / 360° &nbsp; · &nbsp; MOVE TO INSPECT</span>
        </div>
        <div className="visual-caption">
          <div className="caption-copy">
            <span className="caption-label">THE EVERYDAY TEE</span>
            <strong>Form follows feeling.</strong>
          </div>
          <ColorStudy activeColor={activeColor} onColorChange={onColorChange} />
          <span className="caption-index">01 — 03</span>
        </div>
        <div className="visual-side-note">A DIGITAL FITTING STUDY<br />EST. MMXXVI</div>
      </div>
      <div className="hero-bottomline"><span>SCROLL TO EXPERIENCE</span><span>DESIGNED TO BRING FIT CLOSER</span><span>↓</span></div>
    </section>
  );
}
