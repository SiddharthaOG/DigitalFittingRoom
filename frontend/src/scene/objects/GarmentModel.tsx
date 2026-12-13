import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

type Props = { onLoaded: () => void };

export function GarmentModel({ onLoaded }: Props) {
  const group = useRef<THREE.Group>(null);
  const { mouse } = useThree();
  const { scene } = useGLTF("/models/tshirt-hanger.glb");

  const garment = useMemo(() => {
    const clone = scene.clone(true);
    const bounds = new THREE.Box3().setFromObject(clone);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    bounds.getCenter(center);
    bounds.getSize(size);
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
        if ("roughness" in material && typeof material.roughness === "number") {
          material.roughness = Math.max(material.roughness, 0.78);
        }
        if ("metalness" in material && typeof material.metalness === "number") {
          material.metalness = Math.min(material.metalness, 0.04);
        }
        if ("envMapIntensity" in material) material.envMapIntensity = 0.82;
        return material;
      });
      object.material = Array.isArray(object.material) ? refined : refined[0];
    });
    return clone;
  }, [scene]);

  useEffect(() => onLoaded(), [onLoaded]);

  useFrame((state, delta) => {
    if (!group.current) return;
    const time = state.clock.elapsedTime;
    const targetY = mouse.x * 0.18 + Math.sin(time * 0.22) * 0.025;
    const targetX = -mouse.y * 0.07;
    group.current.rotation.y = THREE.MathUtils.damp(group.current.rotation.y, targetY, 2.2, delta);
    group.current.rotation.x = THREE.MathUtils.damp(group.current.rotation.x, targetX, 2.2, delta);
    group.current.position.y = 0.025 + Math.sin(time * 0.7) * 0.025;
    const breath = 1 + Math.sin(time * 1.15) * 0.004;
    group.current.scale.set(1, breath, 1);
  });

  return (
    <group ref={group} position={[0, 0.02, 0]}>
      <primitive object={garment} />
    </group>
  );
}

useGLTF.preload("/models/tshirt-hanger.glb");
