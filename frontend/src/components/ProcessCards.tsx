const PROCESS_CARDS = [
  { number: "01", title: "DISCOVER", heading: "Choose your piece.", copy: "Start with the garment you have in mind. Shape, fabric and detail matter.", foot: "THE GARMENT COMES FIRST" },
  { number: "02", title: "PERSONALISE", heading: "Bring yourself in.", copy: "Add a photo to create a more personal view of the look you are considering.", foot: "YOUR VIEW. YOUR CHOICE." },
  { number: "03", title: "EXPERIENCE", heading: "See it differently.", copy: "Explore the result with a clearer sense of proportion, presence and possibility.", foot: "MAKE THE DECISION YOURS" },
] as const;

function ProcessDiagram({ index }: { index: number }) {
  if (index === 0) {
    return <div className="process-visual process-visual-one" aria-hidden="true"><div className="mini-garment"><img src="/editorial/tshirt-front.webp" alt="" loading="lazy" /></div><span className="orbit orbit-one" /><span className="orbit orbit-two" /></div>;
  }
  if (index === 1) {
    return <div className="process-visual process-visual-two" aria-hidden="true"><div className="portrait-frame"><span className="portrait-head" /><span className="portrait-body" /><span className="portrait-cross" /></div><span className="scan-line" /></div>;
  }
  return <div className="process-visual process-visual-three" aria-hidden="true"><div className="fit-orbit"><span>FIT</span><i /><i /><i /></div><span className="fit-caption">A NEW PERSPECTIVE</span></div>;
}

export function ProcessCards() {
  return (
    <section className="process-section" id="process" aria-labelledby="process-title">
      <span id="how-it-works" className="section-anchor" aria-hidden="true" />
      <div className="section-meta"><span>02 / THE PROCESS</span><span>THREE STEPS. A CLEARER CHOICE.</span></div>
      <div className="process-intro">
        <h2 id="process-title"><span className="reveal-mask"><span data-reveal>From possibility</span></span><span className="reveal-mask"><em data-reveal>to personal.</em></span></h2>
        <p data-fade>Less guesswork. More perspective. A fitting experience designed around the way you actually choose clothes.</p>
      </div>
      <div className="process-grid">
        {PROCESS_CARDS.map((card, index) => (
          <article className="process-card" data-card-reveal key={card.number}>
            <div className="process-card-top"><span>{card.number}</span><span>{card.title}</span></div>
            <ProcessDiagram index={index} />
            <h3>{card.heading}</h3>
            <p>{card.copy}</p>
            <span className="process-foot">{card.foot}</span>
          </article>
        ))}
      </div>
    </section>
  );
}
