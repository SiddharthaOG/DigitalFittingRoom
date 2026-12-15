import { Component, Suspense, type ReactNode, type RefObject } from "react";
import { Canvas } from "@react-three/fiber";
import { Html, PerspectiveCamera, View } from "@react-three/drei";
import * as THREE from "three";
import { MorphSystem } from "./MorphSystem";

type GarmentViewProps = {
  heroViewportRef: RefObject<HTMLDivElement | null>;
  bodyViewportRef: RefObject<HTMLDivElement | null>;
  color: string;
  reducedMotion: boolean;
};

class ModelErrorBoundary extends Component<{ children: ReactNode; label: string; dark?: boolean }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <Html center zIndexRange={[5, 0]}>
          <div className={`scene-load-fallback${this.props.dark ? " scene-load-fallback--dark" : ""}`} role="status">
            <strong>{this.props.label}</strong>
            <span>3D STUDY UNAVAILABLE</span>
            <small>Refresh to retry the model. The editorial experience is still available.</small>
          </div>
        </Html>
      );
    }
    return this.props.children;
  }
}

export function GarmentView({ heroViewportRef, bodyViewportRef, color, reducedMotion }: GarmentViewProps) {
  return (
    <div className="story-canvas-layer" aria-hidden="true">
      <Canvas
        className="story-canvas"
        shadows
        dpr={[1, 1.6]}
        camera={{ position: [0, 0, 5], fov: 35 }}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => gl.setClearColor(new THREE.Color(0x000000), 0)}
      >
        <View track={heroViewportRef as RefObject<HTMLElement>} frames={Infinity}>
          <PerspectiveCamera makeDefault position={[0, 0, 5]} fov={35} />
          <ambientLight intensity={0.58} color="#fff3e4" />
          <hemisphereLight args={["#fff8ef", "#5d4a3e", 0.62]} />
          <directionalLight
            position={[4, 5, 5]}
            intensity={2.15}
            color="#fff8ef"
            castShadow
            shadow-mapSize-width={1024}
            shadow-mapSize-height={1024}
            shadow-bias={-0.0002}
            shadow-normalBias={0.025}
          />
          <spotLight position={[-4, 3, -4]} intensity={2.7} color="#d4a373" />
          <ModelErrorBoundary label="OBJECT STUDY — 001">
            <Suspense fallback={null}>
              <MorphSystem color={color} viewportRef={heroViewportRef} variant="garment" reducedMotion={reducedMotion} />
            </Suspense>
          </ModelErrorBoundary>
        </View>

        <View track={bodyViewportRef as RefObject<HTMLElement>} frames={Infinity}>
          <PerspectiveCamera makeDefault position={[0, 0, 5]} fov={35} />
          <ModelErrorBoundary label="ACT II / SURFACE STUDY" dark>
            <Suspense fallback={null}>
              <MorphSystem color={color} viewportRef={bodyViewportRef} variant="human" reducedMotion={reducedMotion} />
            </Suspense>
          </ModelErrorBoundary>
        </View>
        <View.Port />
      </Canvas>
    </div>
  );
}
