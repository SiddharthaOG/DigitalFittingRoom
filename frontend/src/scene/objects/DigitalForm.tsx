import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useScroll } from "@react-three/drei";
import * as THREE from "three";

export function DigitalForm() {
  const form = useRef<THREE.Group>(null);
  const scroll = useScroll();
  const torsoProfile = useMemo(() => [
    new THREE.Vector2(0.08, -0.9),
    new THREE.Vector2(0.19, -0.82),
    new THREE.Vector2(0.25, -0.48),
    new THREE.Vector2(0.31, -0.12),
    new THREE.Vector2(0.43, 0.28),
    new THREE.Vector2(0.39, 0.48),
    new THREE.Vector2(0.23, 0.57),
    new THREE.Vector2(0.12, 0.62),
  ], []);

  useFrame(({ clock }) => {
    if (!form.current) return;
    const progress = THREE.MathUtils.smoothstep(scroll.offset, 0.02, 0.48);
    form.current.position.x = THREE.MathUtils.lerp(7.0, -1.25, progress);
    form.current.rotation.y = -0.12 + Math.sin(clock.elapsedTime * 0.2) * 0.025;
    form.current.rotation.z = Math.sin(clock.elapsedTime * 0.24) * 0.006;
  });

  return (
    <group ref={form} position={[1.72, -0.3, -1.15]} scale={1.04}>
      <mesh position={[0, 0.23, 0]}>
        <latheGeometry args={[torsoProfile, 48]} />
        <meshPhysicalMaterial color="#d8d0c1" roughness={0.34} metalness={0.12} clearcoat={0.28} clearcoatRoughness={0.38} />
      </mesh>
      <mesh position={[0, 0.94, 0]}>
        <cylinderGeometry args={[0.105, 0.12, 0.22, 24]} />
        <meshStandardMaterial color="#c9c0b2" roughness={0.38} metalness={0.08} />
      </mesh>
      <mesh position={[0, 1.25, 0]}>
        <sphereGeometry args={[0.255, 40, 32]} />
        <meshPhysicalMaterial color="#e1d9cb" roughness={0.3} metalness={0.08} clearcoat={0.25} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.34, 0.42, 0]}>
          <mesh rotation={[0, 0, side * -0.12]} position={[side * 0.1, -0.43, 0]}>
            <capsuleGeometry args={[0.075, 0.72, 8, 16]} />
            <meshStandardMaterial color="#c9c0b2" roughness={0.42} metalness={0.08} />
          </mesh>

        </group>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.14, -1.02, 0]} rotation={[0, 0, side * 0.025]}>
          <capsuleGeometry args={[0.095, 0.92, 8, 18]} />
          <meshStandardMaterial color="#c9c0b2" roughness={0.42} metalness={0.08} />
        </mesh>
      ))}
      <mesh position={[0, -1.55, 0]}>
        <cylinderGeometry args={[0.42, 0.52, 0.08, 48]} />
        <meshStandardMaterial color="#8e806a" metalness={0.62} roughness={0.3} />
      </mesh>
    </group>
  );
}
