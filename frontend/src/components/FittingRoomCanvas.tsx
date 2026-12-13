import { Suspense, useEffect, useState, useRef, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera, Sparkles, View } from "@react-three/drei";
import * as THREE from "three";
import { GarmentModel } from "../scene/objects/GarmentModel";
import { DigitalBody } from "../scene/objects/DigitalBody";

type Props = {
  heroVisualRef: RefObject<HTMLDivElement | null>;
  studioPreviewRef: RefObject<HTMLDivElement | null>;
};

function StoryCamera({ body }: { body: boolean }) {
  const { camera } = useThree();
  const progress = useRef(0);
  useEffect(() => {
    const onProgress = (event: Event) => { progress.current = (event as CustomEvent<number>).detail; };
    window.addEventListener("dfr:story-progress", onProgress);
    return () => window.removeEventListener("dfr:story-progress", onProgress);
  }, []);
  useFrame((_, delta) => {
    const p = progress.current;
    const focus = body ? THREE.MathUtils.smoothstep(p, 0.62, 0.82) : 1 - THREE.MathUtils.smoothstep(p, 0.18, 0.42);
    const targetZ = body ? THREE.MathUtils.lerp(5.65, 5.15, focus) : THREE.MathUtils.lerp(6.15, 5.75, focus);
    const targetY = body ? 0.02 : 0.04;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, 0, 2.8, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 2.8, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 2.8, delta);
    camera.lookAt(0, 0, 0);
  });
  return null;
}

function StudioLighting({ mobile }: { mobile: boolean }) {
  return <>
    <ambientLight intensity={0.32} color="#fff4e8" />
    <hemisphereLight args={["#fff1e3", "#81766b", 0.72]} />
    <directionalLight position={[4, 6, 5]} intensity={2.8} color="#fff2df" />
    <directionalLight position={[-4, 2.5, -3]} intensity={3.1} color="#d4a373" />
    <spotLight position={[0, 5, 4]} intensity={18} angle={0.48} penumbra={0.9} color="#fff5e8" />
    {!mobile && <Sparkles count={12} position={[0, 0, 0]} scale={[2.4, 2.8, 1.1]} size={1.15} speed={0.08} opacity={0.18} color="#a96b61" />}
  </>;
}

export function FittingRoomCanvas({ heroVisualRef, studioPreviewRef }: Props) {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 700px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return <div className="story-canvas" aria-hidden="true">
    <Canvas dpr={mobile ? [1, 1.15] : [1, 1.5]} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}>
      <View track={heroVisualRef as RefObject<HTMLElement>} index={1} frames={Infinity}>
        <PerspectiveCamera makeDefault position={[0, 0.04, 6.15]} fov={36} />
        <Suspense fallback={null}>
          <StoryCamera body={false} />
          <StudioLighting mobile={mobile} />
          <GarmentModel visibleUntil={0.43} mobile={mobile} />
        </Suspense>
      </View>
      <View track={studioPreviewRef as RefObject<HTMLElement>} index={2} frames={Infinity}>
        <PerspectiveCamera makeDefault position={[0, 0.02, 5.65]} fov={36} />
        <Suspense fallback={null}>
          <StoryCamera body />
          <StudioLighting mobile={mobile} />
          <DigitalBody mobile={mobile} viewportRef={studioPreviewRef} />
        </Suspense>
      </View>
      <View.Port />
    </Canvas>
  </div>;
}
