import type { RefObject } from "react";
import { ScrambleText } from "./ScrambleText";

export function Act2DigitalHuman({ viewportRef }: {
  viewportRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <section className="approach-section" id="approach" aria-labelledby="digital-body-title">
      <div className="section-meta"><span>02 / THE DIGITAL BODY</span><span>A NEW WAY TO SEE YOURSELF</span></div>
      <div className="approach-grid">
        <div className="approach-heading">
          <p className="eyebrow" data-fade><span className="eyebrow-line" /> ACT II — THE DIGITAL HUMAN</p>
          <h2 id="digital-body-title">
            <span className="reveal-mask"><span data-reveal>A form</span></span>
            <span className="reveal-mask"><em data-reveal>of your own.</em></span>
          </h2>
        </div>
        <div className="approach-copy" data-fade>
          <p className="large-copy">A digital body takes shape from thousands of points, turning an abstract size chart into a presence you can understand.</p>
          <p>As the garment recedes, a human silhouette gathers from a field of light. It is the bridge between the piece you choose and the person who wears it.</p>
          <a href="#process" className="underlined-link" onClick={(event) => {
            event.preventDefault();
            window.dispatchEvent(new CustomEvent<string>("dfr:navigate", { detail: "#process" }));
          }}>THE BODY, IN A NEW LIGHT <span>↘</span></a>
        </div>
      </div>
      <div
        className="editorial-image morph-viewport"
        ref={viewportRef}
        data-cursor-label="YOUR DIGITAL TWIN"
        data-frame-reveal
        aria-label="Interactive particle human surface study"
      >
        <div className="image-stamp"><span>ACT II / SURFACE STUDY</span><strong>02</strong><span>50,000 POINTS</span></div>
        <div className="twin-label" data-scramble-trigger><span>YOUR DIGITAL TWIN</span><small><ScrambleText text="02 / SURFACE STUDY" /></small></div>
        <div className="morph-caption"><span>GARMENT — HUMAN</span><strong>One surface. A new form.</strong><span>SCROLL TO REASSEMBLE</span></div>
      </div>
    </section>
  );
}
