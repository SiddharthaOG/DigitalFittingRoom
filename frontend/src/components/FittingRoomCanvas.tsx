import { Suspense, useCallback, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import { Environment, ContactShadows, Sparkles } from "@react-three/drei";
import { GarmentModel } from "../scene/objects/GarmentModel";

export function FittingRoomCanvas() {
  const [ready, setReady] = useState(false);
  const [mobile, setMobile] = useState(false);
  const markReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 700px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return (
    <div className="garment-canvas">
      <img className="canvas-poster" src="/editorial/tshirt-hanger.webp" alt="" aria-hidden="true" />
      <Canvas
        camera={{ position: [0, 0.05, 5.65], fov: 34 }}
        dpr={mobile ? [1, 1.15] : [1, 1.5]}
        shadows={!mobile}
        gl={{ antialias: !mobile, alpha: true, powerPreference: "high-performance" }}
      >
        <fog attach="fog" args={["#d8d1c6", 8, 22]} />
        <Suspense fallback={null}>
          <Environment files="/environments/studio_small_03_1k.hdr" environmentIntensity={0.42} />
          <ambientLight intensity={0.24} />
          <spotLight position={[4.5, 6, 5]} intensity={22} angle={0.38} penumbra={0.9} color="#fff4e5" castShadow={!mobile} />
          <spotLight position={[-4, 2.5, -3]} intensity={12} angle={0.55} penumbra={1} color="#b4a5a0" />
          <pointLight position={[0, -1, 3]} intensity={3} color="#fff0d7" />
          <GarmentModel onLoaded={markReady} />
          <ContactShadows position={[0, -1.7, 0]} opacity={0.25} scale={5} blur={2.8} far={3.5} color="#5e554a" />
          <Sparkles count={mobile ? 8 : 22} scale={[4.5, 4.5, 2]} size={1.1} speed={0.12} opacity={0.25} color="#f4e6d0" />
          {!mobile && (
            <EffectComposer multisampling={0}>
              <Bloom intensity={0.08} luminanceThreshold={0.92} luminanceSmoothing={0.18} mipmapBlur />
              <Noise opacity={0.012} />
              <Vignette eskil={false} offset={0.32} darkness={0.24} />
            </EffectComposer>
          )}
        </Suspense>
      </Canvas>
      {!ready && <div className="canvas-loading">PREPARING THE STUDIO <span /></div>}
      <span className="canvas-coordinate">GARMENT STUDY&nbsp; / &nbsp;001</span>
    </div>
  );
}
