import { useState } from "react";

type SampleProfile = "male" | "female";

const SAMPLE_PROFILES = {
  male: {
    label: "MALE MODEL",
    garment: "Olive green regular-fit T-shirt",
    modelSrc: "/demo/male-model.webp",
    garmentSrc: "/demo/male-garment.webp",
    resultSrc: "/demo/male-sample.webp",
    modelAlt: "Fictional male model wearing an off-white T-shirt",
    garmentAlt: "Olive green regular-fit crew-neck T-shirt product image",
    resultAlt: "Fictional male model wearing the olive green sample T-shirt",
  },
  female: {
    label: "FEMALE MODEL",
    garment: "Sage green casual top",
    modelSrc: "/demo/female-model.webp",
    garmentSrc: "/demo/female-garment.webp",
    resultSrc: "/demo/female-sample.webp",
    modelAlt: "Fictional female model wearing a cream casual top",
    garmentAlt: "Sage green casual scoop-neck top product image",
    resultAlt: "Fictional female model wearing the sage green sample top",
  },
} as const;

export function SampleTryOnDemo() {
  const [selectedProfile, setSelectedProfile] = useState<SampleProfile | null>(null);
  const selected = selectedProfile ? SAMPLE_PROFILES[selectedProfile] : null;

  return (
    <section className="sample-demo" id="sample-demo" aria-labelledby="sample-demo-title">
      <div className="sample-demo__heading">
        <div>
          <p className="sample-demo__eyebrow">CURATED SAMPLE / 02 PROFILES</p>
          <h3 id="sample-demo-title">Choose a sample model.</h3>
          <p>Explore the same garment-to-person sequence with two fictional models.</p>
        </div>
        <span className="sample-demo__index">DEMO / 001</span>
      </div>

      <div className="sample-demo__profiles" role="group" aria-label="Choose sample model">
        <button
          type="button"
          className={`sample-demo__profile${selectedProfile === "male" ? " is-selected" : ""}`}
          aria-label="Male sample model — olive green regular-fit T-shirt"
          aria-pressed={selectedProfile === "male"}
          onClick={() => setSelectedProfile("male")}
        >
          <img src={SAMPLE_PROFILES.male.modelSrc} alt="" loading="lazy" />
          <span><strong>01 / MALE</strong><small>Olive green / Regular fit</small></span>
          <span className="sample-demo__profile-arrow" aria-hidden="true">↗</span>
        </button>
        <button
          type="button"
          className={`sample-demo__profile${selectedProfile === "female" ? " is-selected" : ""}`}
          aria-label="Female sample model — sage green casual top"
          aria-pressed={selectedProfile === "female"}
          onClick={() => setSelectedProfile("female")}
        >
          <img src={SAMPLE_PROFILES.female.modelSrc} alt="" loading="lazy" />
          <span><strong>02 / FEMALE</strong><small>Sage green / Casual top</small></span>
          <span className="sample-demo__profile-arrow" aria-hidden="true">↗</span>
        </button>
      </div>

      {selected ? (
        <div className="sample-demo__journey" aria-live="polite">
          <div className="sample-demo__journey-heading">
            <div>
              <p className="sample-demo__eyebrow">{selected.label} / SAMPLE JOURNEY</p>
              <h4>{selected.garment}</h4>
            </div>
            <span>01 — 03</span>
          </div>
          <div className="sample-demo__steps">
            <figure>
              <img src={selected.modelSrc} alt={selected.modelAlt} loading="lazy" />
              <figcaption><span>01</span> SAMPLE MODEL</figcaption>
            </figure>
            <figure>
              <img src={selected.garmentSrc} alt={selected.garmentAlt} loading="lazy" />
              <figcaption><span>02</span> SELECTED GARMENT</figcaption>
            </figure>
            <figure>
              <img src={selected.resultSrc} alt={selected.resultAlt} loading="lazy" />
              <figcaption><span>03</span> SAMPLE TRY-ON</figcaption>
            </figure>
          </div>
          <div className="sample-demo__disclosure">
            <strong>AI-GENERATED SAMPLE IMAGE</strong>
            <p>This is an illustrative sample, not a live Clothsy render. Actual try-on results should be broadly similar in overall appearance, but can vary with the uploaded photo, garment and processing result.</p>
            <small>NO PROVIDER REQUEST IS MADE WHEN VIEWING THIS SAMPLE.</small>
          </div>
        </div>
      ) : (
        <p className="sample-demo__hint" role="status">Select a profile to view its garment and sample result.</p>
      )}
    </section>
  );
}
