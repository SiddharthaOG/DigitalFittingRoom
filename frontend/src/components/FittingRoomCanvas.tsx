import { Suspense, useCallback, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ScrollControls } from "@react-three/drei";
import { NarrativeScene } from "../scene/NarrativeScene";
import { NarrativePanels } from "./NarrativePanels";
import { SceneFallback } from "./SceneFallback";

export type NarrativeEvent = { name: "session" | "tryon" | "poll"; message: string };
type Props = { photoReady: boolean; photoName: string; onPhotoChange: (file?: File) => void; mobile: boolean };

export function FittingRoomCanvas({ photoReady, photoName, onPhotoChange, mobile }: Props) {
  const [events, setEvents] = useState<string[]>([]);
  const [sceneReady, setSceneReady] = useState(false);
  const handleEvent = useCallback((event: NarrativeEvent) => {
    const message = "[Phase 1 placeholder] " + event.message;
    console.info(message);
    setEvents((current) => [...current.slice(-2), message]);
  }, []);

  return (
    <div className="experience-stage">
      <div className="scene-backdrop" aria-hidden="true" />
      <Canvas camera={{ position: [0, 0.3, 8], fov: 38 }} dpr={mobile ? [1, 1.25] : [1, 1.75]}
        gl={{ antialias: !mobile, alpha: true, powerPreference: "high-performance" }} onCreated={() => setSceneReady(true)}>
        <Suspense fallback={null}>
          <ScrollControls pages={4} damping={0.12} maxSpeed={0.35} style={{ zIndex: 3, overflowY: "auto", overflowX: "hidden", overscrollBehaviorY: "contain", WebkitOverflowScrolling: "touch" }}>
            <NarrativeScene photoReady={photoReady} onNarrativeEvent={handleEvent} />
            <NarrativePanels photoReady={photoReady} photoName={photoName} onPhotoChange={onPhotoChange} />
          </ScrollControls>
        </Suspense>
      </Canvas>
      {!sceneReady && <SceneFallback />}
      {events.length > 0 && <aside className="event-console" aria-live="polite">{events.map((event, i) => <p key={i}>{event}</p>)}</aside>}
    </div>
  );
}
