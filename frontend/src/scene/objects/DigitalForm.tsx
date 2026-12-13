import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getPageScrollProgress } from "../../hooks/pageScrollProgress";

export function DigitalForm() {
  const form = useRef<THREE.Group>(null);
  const profile = useMemo(() => [
    new THREE.Vector2(0.15, -1.04),
    new THREE.Vector2(0.22, -0.92),
    new THREE.Vector2(0.26, -0.68),
    new THREE.Vector2(0.28, -0.38),
    new THREE.Vector2(0.32, -0.08),
    new THREE.Vector2(0.4, 0.22),
    new THREE.Vector2(0.52, 0.42),
    new THREE.Vector2(0.55, 0.54),
    new THREE.Vector2(0.49, 0.64),
    new THREE.Vector2(0.3, 0.75),
    new THREE.Vector2(0.16, 0.78),
    new THREE.Vector2(0.125, 0.83),
    new THREE.Vector2(0.125, 1.08),
  ], []);

  useFrame(() => {
    if (!form.current) return;
    const pageProgress = getPageScrollProgress();
    const reveal = THREE.MathUtils.smoothstep(pageProgress, 0.18, 0.42);
    const entranceX = THREE.MathUtils.lerp(8.2, 1.55, reveal);
    form.current.position.set(entranceX, -0.12, -1.2);
    form.current.rotation.set(0, -0.08, 0);
    const scale = 0.94 + reveal * 0.06;
    form.current.scale.set(1.18 * scale, 1.04 * scale, scale);
  });

  return (
    <group ref={form} position={[8.2, -0.12, -1.2]}>
      <mesh castShadow receiveShadow>
        <latheGeometry args={[profile, 64]} />
        <meshPhysicalMaterial color="#b9a98f" roughness={0.62} metalness={0.015} clearcoat={0.12} clearcoatRoughness={0.55} />
      </mesh>
      <mesh position={[0, 0.82, 0]}>
        <torusGeometry args={[0.13, 0.018, 10, 48]} />
        <meshStandardMaterial color="#b79b70" metalness={0.55} roughness={0.42} />
      </mesh>
      <mesh position={[0, -1.18, 0]}>
        <cylinderGeometry args={[0.035, 0.045, 0.36, 32]} />
        <meshStandardMaterial color="#a58c66" metalness={0.62} roughness={0.36} />
      </mesh>
      <mesh position={[0, -1.42, 0]}>
        <cylinderGeometry args={[0.42, 0.48, 0.075, 64]} />
        <meshStandardMaterial color="#090908" metalness={0.12} roughness={0.86} />
      </mesh>
    </group>
  );
}
