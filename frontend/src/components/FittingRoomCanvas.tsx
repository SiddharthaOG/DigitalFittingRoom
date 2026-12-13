import { Suspense, useCallback, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import { NarrativeScene } from "../scene/NarrativeScene";
import { NarrativePanels } from "./NarrativePanels";
import { SceneFallback } from "./SceneFallback";

export type NarrativeEvent = { name: "session" | "tryon" | "poll"; message: string };
type Props = { photoReady: boolean; photoName: string; onPhotoChange: (file?: File) => void; mobile: boolean };

export function FittingRoomCanvas({ photoReady, photoName, onPhotoChange, mobile }: Props) {
  const [sceneReady, setSceneReady] = useState(false);
  const handleEvent = useCallback((event: NarrativeEvent) => {
    const message = "[Phase 1 placeholder] " + event.message;
    console.info(message);
  }, []);

  return (
    <div className="experience-stage">
      <div className="scene-sticky">
        <div className="scene-backdrop" aria-hidden="true" />
        <Canvas
          camera={{ position: [0, 0.2, 8], fov: 38 }}
          dpr={mobile ? [1, 1.15] : [1, 1.35]}
          gl={{ antialias: !mobile, alpha: true, powerPreference: "high-performance" }}
          onCreated={() => setSceneReady(true)}
        >
          <Suspense fallback={null}>
            <NarrativeScene photoReady={photoReady} onNarrativeEvent={handleEvent} />
          </Suspense>
          {!mobile && (
            <EffectComposer multisampling={0}>
              <Bloom intensity={0.07} luminanceThreshold={0.96} luminanceSmoothing={0.12} mipmapBlur />
              <Noise opacity={0.006} />
              <Vignette eskil={false} offset={0.24} darkness={0.58} />
            </EffectComposer>
          )}
        </Canvas>
        {!sceneReady && <SceneFallback />}
      </div>
      <NarrativePanels photoReady={photoReady} photoName={photoName} onPhotoChange={onPhotoChange} />

    </div>
  );
}
