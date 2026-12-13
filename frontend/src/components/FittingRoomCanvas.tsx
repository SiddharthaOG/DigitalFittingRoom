import { Suspense, useEffect, useState, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, DepthOfField, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import { ContactShadows, Sparkles } from "@react-three/drei";
import * as THREE from "three";
import { GarmentModel } from "../scene/objects/GarmentModel";
import { DigitalBody } from "../scene/objects/DigitalBody";

function StoryCamera() {
  const reducedMotion = useRef(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const { camera } = useThree();
  const progress = useRef(0);
  useEffect(() => {
    const onProgress = (event: Event) => { progress.current = (event as CustomEvent<number>).detail; };
    window.addEventListener("dfr:story-progress", onProgress);
    return () => window.removeEventListener("dfr:story-progress", onProgress);
  }, []);
  useFrame((state, delta) => {
    if (reducedMotion.current) return;
    const bodyFocus = THREE.MathUtils.smoothstep(progress.current, 0.28, 0.62);
    const orbit = (1 - bodyFocus) * 0.12;
    const target = new THREE.Vector3(THREE.MathUtils.lerp(0.78, 0.05, bodyFocus) + Math.sin(state.clock.elapsedTime * 0.2) * orbit, THREE.MathUtils.lerp(0.08, 0.02, bodyFocus), THREE.MathUtils.lerp(5.8, 5.15, bodyFocus) + Math.cos(state.clock.elapsedTime * 0.2) * orbit * 0.45);
    camera.position.lerp(target, 1 - Math.exp(-delta * 2.1));
    camera.lookAt(THREE.MathUtils.lerp(0.8, 0.05, bodyFocus), THREE.MathUtils.lerp(0.02, -0.04, bodyFocus), 0);
  });
  return null;
}
function SceneContents({ mobile }: { mobile: boolean }) {
  return (
    <Suspense fallback={null}>
      <StoryCamera />
      <ambientLight intensity={0.28} color="#fff4e8" />
      <hemisphereLight args={["#fff1e3", "#81766b", 0.72]} />
      <directionalLight position={[4, 6, 5]} intensity={3.2} color="#fff2df" />
      <directionalLight position={[-4, 2.5, -3]} intensity={3.4} color="#c78d7e" />
      <spotLight position={[0, 5, 4]} intensity={24} angle={0.48} penumbra={0.9} color="#fff5e8" />
      <GarmentModel visibleUntil={0.43} mobile={mobile} />
      <DigitalBody mobile={mobile} />
      <ContactShadows position={[0.8, -1.45, 0]} opacity={0.22} scale={4.8} blur={3} far={3.5} color="#5e554a" />
      {!mobile && <Sparkles count={20} scale={[5, 5, 3]} size={1.1} speed={0.1} opacity={0.22} color="#a96b61" />}
      {!mobile && <EffectComposer multisampling={0}><DepthOfField focusDistance={0.984} focalLength={0.02} bokehScale={0.7} /><Bloom intensity={0.16} luminanceThreshold={0.78} luminanceSmoothing={0.18} mipmapBlur /><Noise opacity={0.018} /><Vignette eskil={false} offset={0.28} darkness={0.2} /></EffectComposer>}
    </Suspense>
  );
}
export function FittingRoomCanvas() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 700px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return (
    <div className="story-canvas" aria-hidden="true">
      <Canvas camera={{ position: [0.78, 0.08, 5.8], fov: 36 }} dpr={mobile ? [1, 1.15] : [1, 1.5]} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}>
        <SceneContents mobile={mobile} />
      </Canvas>
    </div>
  );
}
