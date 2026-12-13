import { Suspense, useEffect, useMemo, useState, useRef, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, PerspectiveCamera, View } from "@react-three/drei";
import * as THREE from "three";
import { GarmentModel } from "../scene/objects/GarmentModel";
import { GarmentHumanMorph } from "../scene/objects/GarmentHumanMorph";

type Props = {
  heroVisualRef: RefObject<HTMLDivElement | null>;
  approachVisualRef: RefObject<HTMLDivElement | null>;
};

function StoryCamera() {
  const { camera } = useThree();
  const progress = useRef(0);
  const curve = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.04, 6.25),
    new THREE.Vector3(-0.12, 0.08, 5.85),
    new THREE.Vector3(0.18, 0.02, 5.35),
    new THREE.Vector3(0.04, 0.02, 5.05),
  ], false, "catmullrom", 0.42), []);

  useEffect(() => {
    const onProgress = (event: Event) => { progress.current = (event as CustomEvent<number>).detail; };
    window.addEventListener("dfr:story-progress", onProgress);
    return () => window.removeEventListener("dfr:story-progress", onProgress);
  }, []);

  useFrame(() => {
    const p = THREE.MathUtils.clamp(progress.current, 0, 1);
    camera.position.lerp(curve.getPointAt(p), 0.08);
    const dolly = Math.sin(p * Math.PI);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov += (36 - dolly * 4.2 - camera.fov) * 0.08;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(0, 0.02, 0);
  });
  return null;
}

function GarmentLighting({ mobile }: { mobile: boolean }) {
  return <>
    <ambientLight intensity={0.28} color="#fff3e4" />
    <hemisphereLight args={["#fff0dc", "#675044", 0.72]} />
    <spotLight position={[1.2, 4.5, 3.4]} intensity={5} angle={0.48} penumbra={0.52} distance={11} color="#ffffff" castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-bias={-0.00015} />
    <spotLight position={[-0.8, 2.4, -3.2]} intensity={3} angle={0.72} penumbra={0.7} distance={9} color="#d4a373" />
    <directionalLight position={[-3, 2.2, 4]} intensity={2.5} color="#f4dfc7" castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-bias={-0.0001} />
    {!mobile && <ContactShadows position={[0, -1.28, 0]} opacity={0.38} scale={3.6} blur={2.6} far={2.2} resolution={512} color="#49352d" />}
  </>;
}

function BodyLighting() {
  return <>
    <ambientLight intensity={0.18} color="#f5d9c5" />
    <hemisphereLight args={["#f4c9aa", "#260f16", 0.42]} />
    <spotLight position={[0.2, 2.6, -3.5]} intensity={3.2} angle={0.82} penumbra={0.8} color="#d4a373" />
    <pointLight position={[-2.2, 0.8, 2.6]} intensity={1.15} color="#ff8c7a" distance={7} />
  </>;
}

export function FittingRoomCanvas({ heroVisualRef, approachVisualRef }: Props) {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 700px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return <div className="story-canvas" aria-hidden="true">
    <Canvas
      shadows={!mobile}
      dpr={mobile ? [1, 1.25] : [1, 2]}
      gl={{ antialias: !mobile, alpha: true, powerPreference: "high-performance" }}
      camera={{ position: [0, 0, 6], fov: 36 }}
    >
      <View track={heroVisualRef as RefObject<HTMLElement>} index={1} frames={Infinity}>
        <PerspectiveCamera makeDefault position={[0, 0.04, 6.25]} fov={36} />
        <Suspense fallback={null}>
          <StoryCamera />
          <GarmentLighting mobile={mobile} />
          <GarmentModel mobile={mobile} />
        </Suspense>
      </View>
      <View track={approachVisualRef as RefObject<HTMLElement>} index={2} frames={Infinity}>
        <PerspectiveCamera makeDefault position={[0.12, 0.08, 6.4]} fov={36} />
        <Suspense fallback={null}>
          <StoryCamera />
          <BodyLighting />
          <GarmentHumanMorph mobile={mobile} />
        </Suspense>
      </View>
      <View.Port />
    </Canvas>
  </div>;
}
