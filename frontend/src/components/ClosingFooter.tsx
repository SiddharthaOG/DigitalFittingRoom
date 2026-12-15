import { Brand } from "./Navbar";

export function ClosingFooter() {
  return (
    <>
      <section className="closing-section" aria-labelledby="closing-title">
        <p className="eyebrow" data-fade><span className="eyebrow-line" /> THE FUTURE, FITTED TO YOU</p>
        <h2 id="closing-title"><span className="reveal-mask"><span data-reveal>See more.</span></span><span className="reveal-mask"><em data-reveal>Feel certain.</em></span></h2>
        <a href="#top" className="closing-link">BACK TO THE BEGINNING <span>↑</span></a>
        <div className="closing-orbit" aria-hidden="true"><span>DFR</span><i /><i /><i /></div>
      </section>
      <footer className="site-footer">
        <Brand footer />
        <span>AN EXPERIMENT IN FIT, FORM &amp; FEELING.</span>
        <span>AXIAL TECHNOLOGIES<br />© HACKWITHFASHION 2026</span>
        <a href="#top" aria-label="Back to top">↑</a>
      </footer>
    </>
  );
}
