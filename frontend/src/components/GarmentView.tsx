import { Suspense, type RefObject } from "react";
import { Canvas } from "@react-three/fiber";
import { ContactShadows, PerspectiveCamera, View } from "@react-three/drei";
import { MorphSystem } from "./MorphSystem";

type GarmentViewProps = {
  viewportRef: RefObject<HTMLDivElement | null>;
  color: string;
};

export function GarmentView({ viewportRef, color }: GarmentViewProps) {
  return (
    <Canvas
      aria-hidden="true"
      shadows
      dpr={[1, 1.5]}
      camera={{ position: [0, 0, 5], fov: 35 }}
      gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 0,
      }}
    >
      <View track={viewportRef as RefObject<HTMLElement>} frames={Infinity}>
        <PerspectiveCamera makeDefault position={[0, 0, 5]} fov={35} />
        <Suspense fallback={null}>
          <MorphSystem color={color} viewportRef={viewportRef} />
          <ContactShadows
            position={[0, -1.45, 0]}
            opacity={0.32}
            scale={4}
            blur={2.5}
            far={4}
            resolution={512}
            color="#302820"
          />
        </Suspense>
      </View>
      <View.Port />
    </Canvas>
  );
}
