import { lazy, Suspense, useEffect, useState } from "react";
import { StaticExperience } from "./components/StaticExperience";
import { SceneFallback } from "./components/SceneFallback";
import "./styles.css";

const FittingRoomCanvas = lazy(() => import("./components/FittingRoomCanvas").then((module) => ({ default: module.FittingRoomCanvas })));

export default function App() {
  const [photoReady, setPhotoReady] = useState(true);
  const [photoName, setPhotoName] = useState("Demo model selected");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [playMotion, setPlayMotion] = useState(false);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const small = window.matchMedia("(max-width: 700px)");
    const update = () => { setReducedMotion(motion.matches); setMobile(small.matches); };
    update();
    motion.addEventListener("change", update);
    small.addEventListener("change", update);
    return () => { motion.removeEventListener("change", update); small.removeEventListener("change", update); };
  }, []);

  const handlePhotoChange = (file?: File) => {
    if (!file) { setPhotoReady(true); setPhotoName("Demo model selected"); return; }
    if (!file.type.startsWith("image/")) { setPhotoReady(false); setPhotoName("Please choose an image file"); return; }
    setPhotoReady(true);
    setPhotoName(file.name);
  };

  return (
    <main className="experience" id="top">
      <header className="site-header">
        <a className="wordmark" href="#top"><span className="wordmark-mark">D</span><span>DIGITAL FITTING ROOM</span></a>
        <span className="header-track">HACKWITHFASHION 2026 <i /> TRY-ON COMMERCE</span>
      </header>
      {reducedMotion && !playMotion
        ? <StaticExperience onPlay={() => setPlayMotion(true)} />
        : <Suspense fallback={<div className="experience-stage"><SceneFallback /></div>}>
            <FittingRoomCanvas photoReady={photoReady} photoName={photoName} onPhotoChange={handlePhotoChange} mobile={mobile} />
          </Suspense>}
      <footer className="site-footer"><span>AN EXPERIMENT IN FIT, FORM & FEELING</span><span>SCROLL TO EXPLORE ↓</span></footer>
    </main>
  );
}
