import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";

type Props = { visibleUntil: number; mobile: boolean };
export function GarmentModel({ visibleUntil, mobile }: Props) {
  const group = useRef<THREE.Group>(null);
  const { scene } = useGLTF("/models/tshirt-hanger.glb");
  const progressRef = useRef(0);
  const reducedMotion = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const baseScale = mobile ? 0.68 : 1;
  const garment = useMemo(() => {
    const clone = scene.clone(true);
    const bounds = new THREE.Box3().setFromObject(clone);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const scale = 2.5 / size.y;
    clone.scale.setScalar(scale);
    clone.position.set(-center.x * scale, -center.y * scale, -center.z * scale);

    clone.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.receiveShadow = true;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      const refined = materials.map((source) => {
        const material = source.clone();
        material.transparent = true;
        material.opacity = 1;
        material.side = THREE.DoubleSide;
        material.color.multiplyScalar(0.68);
        material.depthWrite = false;
        if ("roughness" in material && typeof material.roughness === "number") material.roughness = Math.max(material.roughness, 0.62);
        if ("metalness" in material && typeof material.metalness === "number") material.metalness = Math.min(material.metalness, 0.04);
        if ("envMapIntensity" in material) material.envMapIntensity = 0.82;
        return material;
      });
      object.material = Array.isArray(object.material) ? refined : refined[0];
    });
    return clone;
  }, [scene]);
  useEffect(() => {
    const onProgress = (event: Event) => { progressRef.current = (event as CustomEvent<number>).detail; };
    window.addEventListener("dfr:story-progress", onProgress);
    return () => window.removeEventListener("dfr:story-progress", onProgress);
  }, []);
  useFrame((state, delta) => {
    if (!group.current) return;
    const progress = progressRef.current;
    const fade = 1 - THREE.MathUtils.smoothstep(progress, 0.22, visibleUntil);
    group.current.visible = fade > 0.005;
    group.current.rotation.y = reducedMotion ? 0 : THREE.MathUtils.damp(group.current.rotation.y, Math.sin(state.clock.elapsedTime * 0.22) * 0.16 + (1 - progress) * 0.18, 2.2, delta);
    group.current.rotation.x = reducedMotion ? 0 : THREE.MathUtils.damp(group.current.rotation.x, Math.sin(state.clock.elapsedTime * 0.18) * 0.035, 2, delta);
    group.current.position.y = reducedMotion ? 0.025 : 0.025 + Math.sin(state.clock.elapsedTime * 0.7) * 0.025;
    group.current.scale.setScalar(baseScale * (1.0 + progress * 0.08));
    group.current.scale.y *= reducedMotion ? 1 : 1 + Math.sin(state.clock.elapsedTime * 1.15) * 0.004;
    group.current.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => { material.opacity = fade; });
    });
  });
  return <group ref={group} position={mobile ? [1.92, -0.1, 0] : [1.52, 0.02, 0]}><primitive object={garment} /></group>;
}
useGLTF.preload("/models/tshirt-hanger.glb");
