import { useRef, useState } from "react";
import { CustomCursor } from "./components/CustomCursor";
import { GarmentView } from "./components/GarmentView";
import { Hero } from "./components/Hero";
import { Loader } from "./components/Loader";
import { useTryon } from "./hooks/useTryon";

export default function App() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [garmentColor, setGarmentColor] = useState("#3A3631");
  const [loaderVisible, setLoaderVisible] = useState(true);
  const { startTryon, ...tryon } = useTryon(() => setGarmentColor("#9B3A31"));

  return (
    <main className="foundation-shell">
      {loaderVisible ? <Loader onComplete={() => setLoaderVisible(false)} /> : null}
      <CustomCursor />
      <Hero
        viewportRef={viewportRef}
        activeColor={garmentColor}
        onColorChange={setGarmentColor}
        tryon={tryon}
        onPhotoSelect={startTryon}
      />
      <GarmentView viewportRef={viewportRef} color={garmentColor} />
    </main>
  );
}
