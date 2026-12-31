import { AtelierDeck, type AtelierSheet } from "./AtelierDeck";

type ProcessImage = {
  src: string;
  alt: string;
  label: string;
  fit: "contain" | "cover";
};

const IMAGE_STUDIES: {
  discover: readonly ProcessImage[];
  personalise: readonly ProcessImage[];
  experience: readonly ProcessImage[];
} = {
  discover: [
    {
      src: "/demo/male-garment.webp",
      alt: "Olive green regular-fit T-shirt garment sample",
      label: "OLIVE / TEE",
      fit: "contain",
    },
    {
      src: "/demo/female-garment.webp",
      alt: "Sage green casual top garment sample",
      label: "SAGE / TOP",
      fit: "contain",
    },
  ],
  personalise: [
    {
      src: "/demo/male-model.webp",
      alt: "AI-generated male demo model wearing an olive green T-shirt",
      label: "MALE MODEL",
      fit: "cover",
    },
    {
      src: "/demo/female-model.webp",
      alt: "AI-generated female demo model wearing a sage green top",
      label: "FEMALE MODEL",
      fit: "cover",
    },
  ],
  experience: [
    {
      src: "/demo/male-sample.webp",
      alt: "AI-generated male sample try-on result",
      label: "MALE SAMPLE",
      fit: "cover",
    },
    {
      src: "/demo/female-sample.webp",
      alt: "AI-generated female sample try-on result",
      label: "FEMALE SAMPLE",
      fit: "cover",
    },
  ],
};

const PROCESS_CARDS = [
  {
    number: "01",
    title: "DISCOVER",
    heading: "Choose your piece.",
    copy: "Start with the garment you have in mind. Shape, fabric and detail matter.",
    foot: "THE GARMENT COMES FIRST",
    images: IMAGE_STUDIES.discover,
    visual: "garments",
  },
  {
    number: "02",
    title: "PERSONALISE",
    heading: "Bring yourself in.",
    copy: "Add a photo to create a more personal view of the look you are considering.",
    foot: "YOUR VIEW. YOUR CHOICE.",
    images: IMAGE_STUDIES.personalise,
    visual: "models",
  },
  {
    number: "03",
    title: "EXPERIENCE",
    heading: "See it differently.",
    copy: "Explore the result with a clearer sense of proportion, presence and possibility.",
    foot: "MAKE THE DECISION YOURS",
    images: IMAGE_STUDIES.experience,
    visual: "results",
  },
] as const;

const ATELIER_SHEETS: readonly AtelierSheet[] = [
  {
    number: "01",
    title: "DISCOVER",
    fileLabel: "GARMENT.SPEC",
    heading: "Choose your piece.",
    copy: "Start with the garment you have in mind. Shape, fabric and detail matter.",
    images: IMAGE_STUDIES.discover,
    details: [
      "Inspect silhouette, neckline drape, and colourway under studio lighting.",
      "Compare reference garment measurements before starting a fitting.",
      "Switch between Bone, Rust, and Dark Olive finishes interactively.",
    ],
    foot: "THE GARMENT COMES FIRST",
  },
  {
    number: "02",
    title: "PERSONALISE",
    fileLabel: "PORTRAIT.CFG",
    heading: "Bring yourself in.",
    copy: "Add a photo to create a more personal view of the look you are considering.",
    images: IMAGE_STUDIES.personalise,
    details: [
      "Local preview stays inside your browser before you consent to generate.",
      "Explicit session-only consent gates every fitting generation request.",
      "Clear size and garment pairing keeps every comparison consistent.",
    ],
    foot: "YOUR VIEW. YOUR CHOICE.",
  },
  {
    number: "03",
    title: "EXPERIENCE",
    fileLabel: "FIT_NOTE.DOC",
    heading: "See it differently.",
    copy: "Explore the result with a clearer sense of proportion, presence and possibility.",
    images: IMAGE_STUDIES.experience,
    details: [
      "Review estimated fit score, confidence level, and zone notes side by side.",
      "Detach or copy your atelier fitting ticket as a concise session summary.",
      "Ask the Fit Concierge for styling context grounded in your active garment.",
    ],
    foot: "MAKE THE DECISION YOURS",
  },
];

function ProcessVisual({
  images,
  visual,
}: {
  images: readonly ProcessImage[];
  visual: string;
}) {
  return (
    <div className={`process-visual process-visual--${visual}`}>
      <div className="process-visual__pair">
        {images.map((image) => (
          <figure className="process-visual__figure" key={image.src}>
            <img src={image.src} alt={image.alt} loading="lazy" decoding="async" />
            <figcaption>{image.label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

export function ProcessCards() {
  return (
    <>
      <section className="process-section process-section--atelier" id="process" aria-labelledby="atelier-process-title">
        <span id="how-it-works" className="section-anchor" aria-hidden="true" />
        <div className="section-meta">
          <span>02 / THE ATELIER</span>
          <span>THREE SHEETS. ONE CONSIDERED PROCESS.</span>
        </div>
        <div className="process-intro">
          <h2 id="atelier-process-title">
            <span className="reveal-mask"><span data-reveal>A considered</span></span>
            <span className="reveal-mask"><em data-reveal>process.</em></span>
          </h2>
          <div className="process-intro__aside">
            <p data-fade>Open the fitting dossier. Each sheet follows the journey from the garment you choose to the perspective you take away.</p>
          </div>
        </div>
        <AtelierDeck sheets={ATELIER_SHEETS} />
      </section>

      <section className="process-section process-section--index" id="process-index" aria-labelledby="process-title">
        <div className="section-meta">
          <span>03 / THE INDEX DECK</span>
          <span>THE PROCESS, IN THREE FRAMES.</span>
        </div>
        <div className="process-intro">
          <h2 id="process-title">
            <span className="reveal-mask"><span data-reveal>From possibility</span></span>
            <span className="reveal-mask"><em data-reveal>to personal.</em></span>
          </h2>
          <div className="process-intro__aside">
            <p data-fade>Less guesswork. More perspective. A fitting experience designed around the way you actually choose clothes.</p>
          </div>
        </div>
        <div className="process-grid">
          {PROCESS_CARDS.map((card) => (
            <article className="process-card" data-card-reveal key={card.number}>
              <div className="process-card-top"><span>{card.number}</span><span>{card.title}</span></div>
              <ProcessVisual images={card.images} visual={card.visual} />
              <h3>{card.heading}</h3>
              <p>{card.copy}</p>
              <span className="process-foot">{card.foot}</span>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
