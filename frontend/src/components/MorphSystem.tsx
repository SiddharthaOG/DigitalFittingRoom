import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, useGLTF } from "@react-three/drei";
import gsap from "gsap";
import * as THREE from "three";
import { SolidGarment } from "../scene/objects/SolidGarment";
import { getCachedSurfaceSamples, normalizeModel } from "../scene/utils/morphGeometry";
import { particleFragmentShader, particleVertexShader } from "../scene/shaders/morphShaders";
import { scrollStore } from "../lib/scrollStore";

const POINT_COUNT = 50_000;
const GARMENT_URL = "/models/garment.glb";
const BODY_URL = "/models/body.glb";

type MorphSystemProps = {
  color: string;
  viewportRef: RefObject<HTMLDivElement | null>;
  variant: "garment" | "human";
  reducedMotion: boolean;
};

export function MorphSystem({ color, viewportRef, variant, reducedMotion }: MorphSystemProps) {
  const { scene: garmentScene } = useGLTF(GARMENT_URL);
  const { scene: bodyScene } = useGLTF(BODY_URL);
  const { gl } = useThree();
  const shadows = useRef<THREE.Group>(null);
  const pointsGroup = useRef<THREE.Group>(null);
  const initialColor = useRef(color);

  const garmentModel = useMemo(() => {
    if (variant !== "garment") return null;
    const normalized = normalizeModel(garmentScene);
    normalized.geometry.dispose();
    return normalized.object;
  }, [garmentScene, variant]);
  const garmentSamples = useMemo(() => getCachedSurfaceSamples(garmentScene, POINT_COUNT), [garmentScene]);
  const bodySamples = useMemo(() => getCachedSurfaceSamples(bodyScene, POINT_COUNT), [bodyScene]);

  const uniforms = useMemo(() => ({
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uColor: { value: new THREE.Color(initialColor.current) },
    uRimColor: { value: new THREE.Color(initialColor.current).lerp(new THREE.Color("#F4C9A8"), 0.65) },
    uMouse: { value: new THREE.Vector2() },
  }), []);

  const points = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(garmentSamples.positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(garmentSamples.normals, 3));
    geometry.setAttribute("bodyPos", new THREE.BufferAttribute(bodySamples.positions, 3));
    geometry.setAttribute("bodyNormal", new THREE.BufferAttribute(bodySamples.normals, 3));

    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: particleVertexShader,
      fragmentShader: particleFragmentShader,
      transparent: true,
      depthWrite: true,
      depthTest: true,
      blending: THREE.NormalBlending,
      toneMapped: false,
    });

    const particleMesh = new THREE.Points(geometry, material);
    particleMesh.name = `morph-particles-${variant}`;
    particleMesh.visible = false;
    particleMesh.frustumCulled = false;
    particleMesh.renderOrder = 2;
    particleMesh.userData.pointCount = POINT_COUNT;
    return particleMesh;
  }, [bodySamples, garmentSamples, uniforms, variant]);

  useEffect(() => {
    const target = new THREE.Color(color);
    const rim = target.clone().lerp(new THREE.Color("#F4C9A8"), 0.65);
    const tweens = [
      gsap.to(uniforms.uColor.value, { r: target.r, g: target.g, b: target.b, duration: 0.75, ease: "power2.out", overwrite: true, onUpdate: () => { if (import.meta.env.DEV) document.documentElement.dataset.dfrParticleColor = uniforms.uColor.value.getHexString(); } }),
      gsap.to(uniforms.uRimColor.value, { r: rim.r, g: rim.g, b: rim.b, duration: 0.75, ease: "power2.out", overwrite: true }),
    ];
    return () => tweens.forEach((tween) => tween.kill());
  }, [color, uniforms]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const move = (event: PointerEvent) => {
      const bounds = viewport.getBoundingClientRect();
      uniforms.uMouse.value.set(
        THREE.MathUtils.clamp(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -1, 1),
        THREE.MathUtils.clamp(-((event.clientY - bounds.top) / bounds.height) * 2 + 1, -1, 1),
      );
    };
    const leave = () => uniforms.uMouse.value.set(0, 0);
    viewport.addEventListener("pointermove", move, { passive: true });
    viewport.addEventListener("pointerleave", leave);
    return () => {
      viewport.removeEventListener("pointermove", move);
      viewport.removeEventListener("pointerleave", leave);
    };
  }, [uniforms, viewportRef]);

  useEffect(() => () => {
    points.geometry.dispose();
    (points.material as THREE.Material).dispose();
  }, [points]);

  useFrame((state, delta) => {
    const target = scrollStore.morphProgress;
    uniforms.uProgress.value = reducedMotion
      ? target
      : THREE.MathUtils.damp(uniforms.uProgress.value, target, 9, delta);
    uniforms.uTime.value = reducedMotion ? 0 : state.clock.elapsedTime;
    if (import.meta.env.DEV && variant === "human") {
      document.documentElement.dataset.dfrMotionTime = String(uniforms.uTime.value);
    }
    uniforms.uPixelRatio.value = gl.getPixelRatio();
    points.visible = uniforms.uProgress.value > 0.012;

    if (pointsGroup.current) {
      pointsGroup.current.rotation.y = reducedMotion
        ? uniforms.uMouse.value.x * 0.18
        : state.clock.elapsedTime * 0.16 + uniforms.uMouse.value.x * 0.18;
      pointsGroup.current.rotation.x = THREE.MathUtils.damp(pointsGroup.current.rotation.x, uniforms.uMouse.value.y * -0.09, 4, delta);
      pointsGroup.current.rotation.z = THREE.MathUtils.damp(pointsGroup.current.rotation.z, uniforms.uMouse.value.x * -0.055, 4, delta);
      const breath = reducedMotion ? 1 : 1 + Math.sin(state.clock.elapsedTime * 0.72) * 0.004 * uniforms.uProgress.value;
      pointsGroup.current.scale.setScalar(breath);
    }
    if (shadows.current) shadows.current.visible = uniforms.uProgress.value < 0.28;
  });

  return (
    <>
      {garmentModel ? (
        <SolidGarment
          model={garmentModel}
          color={color}
          progress={uniforms.uProgress}
          mouse={uniforms.uMouse}
          reducedMotion={reducedMotion}
        />
      ) : null}
      <group ref={pointsGroup}><primitive object={points} /></group>
      {variant === "garment" ? (
        <ContactShadows
          ref={shadows}
          position={[0, -1.45, 0]}
          opacity={0.34}
          scale={2.7}
          blur={2.8}
          far={1.7}
          resolution={512}
          color="#302820"
        />
      ) : null}
    </>
  );
}
