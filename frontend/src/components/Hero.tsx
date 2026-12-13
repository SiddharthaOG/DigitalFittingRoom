import type { RefObject } from "react";

const SWATCHES = [
  { id: "bone", label: "Bone", color: "#E8DFD2" },
  { id: "rust", label: "Rust", color: "#9B3A31" },
  { id: "dark-olive", label: "Dark Olive", color: "#3A3631" },
] as const;

type HeroProps = {
  viewportRef: RefObject<HTMLDivElement | null>;
  activeColor: string;
  onColorChange: (color: string) => void;
};

export function Hero({ viewportRef, activeColor, onColorChange }: HeroProps) {
  return (
    <section className="foundation-hero" aria-labelledby="hero-title">
      <div className="foundation-story">
        <div className="foundation-hero__copy">
          <p className="foundation-eyebrow">
            <span aria-hidden="true" />
            THE NEXT DIMENSION OF TRY-ON
          </p>

          <h1 id="hero-title" className="foundation-title">
            <span>Clothes</span>
            <em>in context.</em>
            <span>Confidence</span>
            <span>in every fit.</span>
          </h1>

          <p className="foundation-description">
            A more considered way to discover how a garment looks, moves and belongs to you — before it ever reaches your door.
          </p>

          <div className="foundation-swatches" aria-label="Choose garment colour">
            <span className="foundation-swatches__label">COLOUR STUDY</span>
            <div className="foundation-swatches__options">
              {SWATCHES.map((swatch) => {
                const isActive = activeColor === swatch.color;

                return (
                  <button
                    key={swatch.id}
                    type="button"
                    className={`foundation-swatch${isActive ? " active" : ""}`}
                    style={{ backgroundColor: swatch.color }}
                    aria-label={swatch.label}
                    aria-pressed={isActive}
                    title={swatch.label}
                    onClick={() => onColorChange(swatch.color)}
                  />
                );
              })}
            </div>
            <span className="foundation-swatches__selection" aria-live="polite">
              {SWATCHES.find((swatch) => swatch.color === activeColor)?.label}
            </span>
          </div>

          <div className="foundation-index" aria-hidden="true">
            <span>01</span>
            <i />
            SCROLL TO REASSEMBLE
          </div>
        </div>

        <div className="foundation-hero__copy foundation-act-two">
          <p className="foundation-eyebrow">
            <span aria-hidden="true" />
            ACT II — THE DIGITAL HUMAN
          </p>
          <h2 className="foundation-title foundation-title--secondary">
            <span>A form</span>
            <em>of your own.</em>
          </h2>
          <p className="foundation-description">
            Fifty thousand points move from garment to human, turning an abstract size chart into a presence you can understand.
          </p>
          <div className="foundation-index" aria-hidden="true">
            <span>02</span>
            <i />
            50,000 POINTS / ONE CONTINUOUS FORM
          </div>
        </div>
      </div>

      <div className="foundation-visual-track">
        <div
          id="garment-viewport"
          ref={viewportRef}
          style={{ width: "100%", height: "100vh", position: "relative" }}
        />
      </div>
    </section>
  );
}
