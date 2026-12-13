import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import gsap from "gsap";

type Props = { visibleUntil: number; mobile: boolean };

export function GarmentModel({ visibleUntil, mobile }: Props) {
  const group = useRef<THREE.Group>(null);
  const { scene } = useGLTF("/models/tshirt-hanger.glb");
  const progressRef = useRef(0);
  const velocityRef = useRef(0);
  const flutterRef = useRef(0);
  const lastProgress = useRef({ value: 0, time: 0 });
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
        material.depthWrite = true;
        if (material instanceof THREE.MeshStandardMaterial) {
          material.roughness = 0.94;
          material.metalness = 0;
          material.normalScale.set(0.82, 0.82);
          material.envMapIntensity = 0.65;
          material.color.set("#e8dfd2");
        }
        return material;
      });
      object.material = Array.isArray(object.material) ? refined : refined[0];
    });
    return clone;
  }, [scene]);

  useEffect(() => {
    const onProgress = (event: Event) => {
      const value = (event as CustomEvent<number>).detail;
      const now = performance.now();
      const elapsed = Math.max((now - lastProgress.current.time) / 1000, 0.016);
      velocityRef.current = THREE.MathUtils.clamp((value - lastProgress.current.value) / elapsed, -2, 2);
      lastProgress.current = { value, time: now };
      progressRef.current = value;
    };
    const onPalette = (event: Event) => {
      const detail = (event as CustomEvent<{ garment: string }>).detail;
      garment.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          if (material instanceof THREE.MeshStandardMaterial) {
            const target = new THREE.Color(detail.garment);
            gsap.to(material.color, { r: target.r, g: target.g, b: target.b, duration: 0.85, ease: "power2.out" });
          }
        });
      });
    };
    window.addEventListener("dfr:story-progress", onProgress);
    window.addEventListener("dfr:palette", onPalette);
    return () => {
      window.removeEventListener("dfr:story-progress", onProgress);
      window.removeEventListener("dfr:palette", onPalette);
      garment.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      });
    };
  }, [garment]);

  useFrame((state, delta) => {
    if (!group.current) return;
    const progress = progressRef.current;
    const fade = 1 - THREE.MathUtils.smoothstep(progress, 0.22, visibleUntil);
    group.current.visible = fade > 0.005;
    flutterRef.current = reducedMotion ? 0 : THREE.MathUtils.damp(flutterRef.current, velocityRef.current, 5, delta);
    const flutter = flutterRef.current;
    group.current.rotation.y = reducedMotion ? 0 : THREE.MathUtils.damp(group.current.rotation.y, Math.sin(state.clock.elapsedTime * 0.22) * 0.12 + (1 - progress) * 0.16, 2.2, delta);
    group.current.rotation.x = reducedMotion ? 0 : THREE.MathUtils.damp(group.current.rotation.x, Math.sin(state.clock.elapsedTime * 0.18) * 0.025, 2, delta);
    group.current.rotation.z = reducedMotion ? 0 : THREE.MathUtils.damp(group.current.rotation.z, Math.sin(state.clock.elapsedTime * 0.8) * 0.006 + flutter * 0.018, 3, delta);
    group.current.position.y = reducedMotion ? 0.025 : 0.025 + Math.sin(state.clock.elapsedTime * 0.7) * 0.018 + flutter * 0.01;
    group.current.scale.setScalar(baseScale * (1.0 + progress * 0.04));
    group.current.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => { material.opacity = fade; });
    });
  });

  return <group ref={group} position={[0, 0.02, 0]}><primitive object={garment} /></group>;
}

useGLTF.preload("/models/tshirt-hanger.glb");
