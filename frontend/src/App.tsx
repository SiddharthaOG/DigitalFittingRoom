import { useRef, useState } from "react";
import { CustomCursor } from "./components/CustomCursor";
import { GarmentView } from "./components/GarmentView";
import { Hero } from "./components/Hero";

export default function App() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [garmentColor, setGarmentColor] = useState("#3A3631");

  return (
    <main className="foundation-shell">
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
