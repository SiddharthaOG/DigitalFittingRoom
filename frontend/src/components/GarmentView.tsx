import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Canvas } from "@react-three/fiber";
import { Html, PerspectiveCamera, View } from "@react-three/drei";
import gsap from "gsap";
import * as THREE from "three";
import { MorphSystem } from "./MorphSystem";
import { SWATCHES } from "../lib/palette";

type GarmentViewProps = {
  heroViewportRef: RefObject<HTMLDivElement | null>;
  bodyViewportRef: RefObject<HTMLDivElement | null>;
  color: string;
  reducedMotion: boolean;
  isPaused: boolean;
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

const MOBILE_VIEW_QUERY = "(max-width: 700px), (pointer: coarse)";

export function GarmentView({ heroViewportRef, bodyViewportRef, color, reducedMotion, isPaused }: GarmentViewProps) {
  const initialColor = useRef(color);
  const [boundedYaw, setBoundedYaw] = useState(() => (
    typeof window !== "undefined" && window.matchMedia(MOBILE_VIEW_QUERY).matches
  ));

  useEffect(() => {
    const media = window.matchMedia(MOBILE_VIEW_QUERY);
    const update = () => setBoundedYaw(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const colorState = useMemo(() => {
    const value = new THREE.Color(initialColor.current);
    return {
      value,
      rim: value.clone().lerp(new THREE.Color(SWATCHES[0].color), 0.65),
    };
  }, []);

  useEffect(() => {
    const target = new THREE.Color(color);
    const rim = target.clone().lerp(new THREE.Color(SWATCHES[0].color), 0.65);
    const timeline = gsap.timeline()
      .to(colorState.value, {
        r: target.r,
        g: target.g,
        b: target.b,
        duration: 0.75,
        ease: "power2.out",
        overwrite: true,
      }, 0)
      .to(colorState.rim, {
        r: rim.r,
        g: rim.g,
        b: rim.b,
        duration: 0.75,
        ease: "power2.out",
        overwrite: true,
      }, 0);
    return () => { timeline.kill(); };
  }, [color, colorState]);

  return (
    <div className="story-canvas-layer" aria-hidden="true">
      <Canvas
        className="story-canvas"
        frameloop={isPaused ? "never" : "always"}
        fallback={(
          <div className="scene-load-fallback scene-load-fallback--webgl" role="status">
            <strong>STATIC STUDY</strong>
            <span>3D PREVIEW UNAVAILABLE</span>
            <small>The editorial experience remains available without WebGL.</small>
          </div>
        )}
        shadows
        dpr={boundedYaw ? [1, 1.25] : [1, 1.6]}
        resize={{ scroll: false, debounce: { scroll: 50, resize: 150 } }}
        camera={{ position: [0, 0, 5], fov: 35 }}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => gl.setClearColor(new THREE.Color(0x000000), 0)}
      >
        <View track={heroViewportRef as RefObject<HTMLElement>} frames={Infinity}>
          <PerspectiveCamera makeDefault position={[0, 0, 5]} fov={35} />
          <ambientLight intensity={0.58} color={SWATCHES[0].color} />
          <hemisphereLight args={[SWATCHES[0].color, SWATCHES[2].color, 0.62]} />
          <directionalLight
            position={[4, 5, 5]}
            intensity={2.15}
            color={SWATCHES[0].color}
            castShadow
            shadow-mapSize-width={1024}
            shadow-mapSize-height={1024}
            shadow-bias={-0.0002}
            shadow-normalBias={0.025}
          />
          <spotLight position={[-4, 3, -4]} intensity={2.7} color={SWATCHES[1].color} />
          <ModelErrorBoundary label="OBJECT STUDY — 001">
            <Suspense fallback={null}>
              <MorphSystem color={colorState.value} rimColor={colorState.rim} viewportRef={heroViewportRef} variant="garment" reducedMotion={reducedMotion} boundedYaw={boundedYaw} />
            </Suspense>
          </ModelErrorBoundary>
        </View>

        <View track={bodyViewportRef as RefObject<HTMLElement>} frames={Infinity}>
          <PerspectiveCamera makeDefault position={[0, 0, 5]} fov={35} />
          <ModelErrorBoundary label="ACT II / SURFACE STUDY" dark>
            <Suspense fallback={null}>
              <MorphSystem color={colorState.value} rimColor={colorState.rim} viewportRef={bodyViewportRef} variant="human" reducedMotion={reducedMotion} boundedYaw={boundedYaw} />
            </Suspense>
          </ModelErrorBoundary>
        </View>
        <View.Port />
      </Canvas>
    </div>
  );
}
