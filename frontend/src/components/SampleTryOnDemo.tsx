import { useState } from "react";

type SampleProfile = "male" | "female";

const SAMPLE_PROFILES = {
  male: {
    label: "MALE MODEL",
    garment: "Olive green regular-fit T-shirt",
    modelSrc: "/demo/male-model.webp",
    garmentSrc: "/demo/live-olive-garment.png",
    resultSrc: "/demo/live-olive-tryon.png",
    modelAlt: "Fictional male demo model before the try-on",
    garmentAlt: "Olive green regular-fit crew-neck T-shirt used in the live Clothsy test",
    resultAlt: "Actual completed Clothsy try-on result: fictional male model wearing the olive green T-shirt",
    resultLabel: "LIVE CLOTHSY RESULT",
    disclosureTitle: "LIVE PROVIDER RESULT / CLOTHSY",
    disclosure: "This image was returned by a completed Clothsy sandbox try-on using the generated demo model and the olive green garment shown here. It is a saved result from a real provider request, not a mock render. Viewing or downloading it does not submit another request.",
    garmentDownload: "Download garment",
    resultDownload: "Download live try-on",
    assetNote: "SAVED CLOTHSY RESULT / NO NEW PROVIDER REQUEST",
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
    resultLabel: "ILLUSTRATIVE SAMPLE",
    disclosureTitle: "AI-GENERATED SAMPLE IMAGE",
    disclosure: "This female profile is an illustrative sample, not a live Clothsy render. No provider request is made when viewing this sample.",
    garmentDownload: "Download garment",
    resultDownload: "Download sample image",
    assetNote: "ILLUSTRATIVE SAMPLE / NO PROVIDER REQUEST",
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
          <p>Explore the garment-to-person sequence with two fictional models.</p>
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
          <span><strong>01 / MALE</strong><small>Olive green / Live Clothsy result</small></span>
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
          <span><strong>02 / FEMALE</strong><small>Sage green / Sample image</small></span>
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
              <img src={selected.modelSrc} alt={selected.modelAlt} loading="eager" />
              <figcaption><span>01</span> SAMPLE MODEL</figcaption>
            </figure>
            <figure>
              <img src={selected.garmentSrc} alt={selected.garmentAlt} loading="eager" />
              <figcaption><span>02</span> SELECTED GARMENT</figcaption>
              <a className="sample-demo__download" href={selected.garmentSrc} download>↓ {selected.garmentDownload}</a>
            </figure>
            <figure>
              <img src={selected.resultSrc} alt={selected.resultAlt} loading="eager" />
              <figcaption><span>03</span> {selected.resultLabel}</figcaption>
              <a className="sample-demo__download" href={selected.resultSrc} download>↓ {selected.resultDownload}</a>
            </figure>
          </div>
          <div className="sample-demo__disclosure">
            <strong>{selected.disclosureTitle}</strong>
            <p>{selected.disclosure}</p>
            <small>{selected.assetNote}</small>
          </div>
        </div>
      ) : (
        <p className="sample-demo__hint" role="status">Select a profile to view its garment and try-on result.</p>
      )}
    </section>
  );
}
