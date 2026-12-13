import { Suspense, useEffect, useMemo, useState, useRef, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera, View } from "@react-three/drei";
import * as THREE from "three";
import { GarmentModel } from "../scene/objects/GarmentModel";
import { GarmentHumanMorph } from "../scene/objects/GarmentHumanMorph";

type Props = {
  heroVisualRef: RefObject<HTMLDivElement | null>;
  approachVisualRef: RefObject<HTMLDivElement | null>;
};

function StoryCamera({ body }: { body: boolean }) {
  const { camera } = useThree();
  const progress = useRef(0);
  const curve = useMemo(() => new THREE.CatmullRomCurve3(
    body
      ? [new THREE.Vector3(0.12, 0.08, 6.4), new THREE.Vector3(0.3, 0.12, 5.6), new THREE.Vector3(0.04, 0.02, 4.95), new THREE.Vector3(0, 0.04, 5.25)]
      : [new THREE.Vector3(0, 0.04, 6.25), new THREE.Vector3(-0.18, 0.08, 5.8), new THREE.Vector3(0.1, 0.02, 5.35)],
    false,
    "catmullrom",
    0.42,
  ), [body]);

  useEffect(() => {
    const eventName = body ? "dfr:morph-progress" : "dfr:story-progress";
    const onProgress = (event: Event) => { progress.current = (event as CustomEvent<number>).detail; };
    window.addEventListener(eventName, onProgress);
    return () => window.removeEventListener(eventName, onProgress);
  }, []);

  useFrame(() => {
    const p = THREE.MathUtils.clamp(progress.current, 0, 1);
    const target = curve.getPointAt(p);
    camera.position.lerp(target, 0.08);
    const dolly = Math.sin(p * Math.PI);
    const targetFov = body ? 36 - dolly * 5.5 : 36 - dolly * 3.2;
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov += (targetFov - camera.fov) * 0.08;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(0, body ? 0.02 : 0, 0);
  });
  return null;
}

function StudioLighting() {
  return <>
    <color attach="background" args={["#572824"]} />
    <ambientLight intensity={0.48} color="#fff0df" />
    <hemisphereLight args={["#ffe9d5", "#542b28", 0.85]} />
    <directionalLight position={[4, 6, 5]} intensity={2.4} color="#fff0dc" />
    <directionalLight position={[-4, 2.5, -3]} intensity={3.6} color="#d4a373" />
    <pointLight position={[0, 1.8, -2.2]} intensity={2.2} color="#a8473d" distance={6} />
    <spotLight position={[0, 5, 4]} intensity={14} angle={0.5} penumbra={0.9} color="#fff4e8" />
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
      dpr={mobile ? [1, 1.25] : [1, 1.5]}
      gl={{ antialias: !mobile, alpha: true, powerPreference: "high-performance" }}
      camera={{ position: [0, 0, 6], fov: 36 }}
    >
      <View track={heroVisualRef as RefObject<HTMLElement>} index={1} frames={Infinity}>
        <PerspectiveCamera makeDefault position={[0, 0.04, 6.25]} fov={36} />
        <Suspense fallback={null}>
          <StoryCamera body={false} />
          <StudioLighting />
          <GarmentModel visibleUntil={0.36} mobile={mobile} />
        </Suspense>
      </View>
      <View track={approachVisualRef as RefObject<HTMLElement>} index={2} frames={Infinity}>
        <PerspectiveCamera makeDefault position={[0.12, 0.08, 6.4]} fov={36} />
        <Suspense fallback={null}>
          <StoryCamera body />
          <StudioLighting />
          <GarmentHumanMorph mobile={mobile} />
        </Suspense>
      </View>
      <View.Port />
    </Canvas>
  </div>;
}
