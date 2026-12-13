import { useRef, useState } from "react";
import { CustomCursor } from "./components/CustomCursor";
import { GarmentView } from "./components/GarmentView";
import { Hero } from "./components/Hero";
import { Loader } from "./components/Loader";

export default function App() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [garmentColor, setGarmentColor] = useState("#3A3631");
  const [loaderVisible, setLoaderVisible] = useState(true);

  return (
    <main className="foundation-shell">
      {loaderVisible ? <Loader onComplete={() => setLoaderVisible(false)} /> : null}
      <CustomCursor />
      <Hero
        viewportRef={viewportRef}
        activeColor={garmentColor}
        onColorChange={setGarmentColor}
      />
      <GarmentView viewportRef={viewportRef} color={garmentColor} />
    </main>
  );
}
