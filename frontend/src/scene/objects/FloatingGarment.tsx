import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useScroll } from "@react-three/drei";
import * as THREE from "three";

export function FloatingGarment() {
  const group = useRef<THREE.Group>(null);
  const scroll = useScroll();
  useFrame(({ clock }) => {
    if (!group.current) return;
    const progress = scroll.offset;
    let x = -2;
    if (progress >= .2 && progress < .5) x = THREE.MathUtils.lerp(-2, 2, THREE.MathUtils.smoothstep((progress - .2) / .3, 0, 1));
    else if (progress >= .5 && progress < .8) x = THREE.MathUtils.lerp(2, -2, THREE.MathUtils.smoothstep((progress - .5) / .3, 0, 1));
    group.current.position.set(x, .25 + Math.sin(clock.elapsedTime * .7) * .12, 0);
    group.current.rotation.y = Math.sin(clock.elapsedTime * .22) * .16;
  });
  return <group ref={group} position={[-2, .2, 0]}>
    <mesh castShadow><boxGeometry args={[1.45, 1.9, .16, 8, 8, 2]} /><meshStandardMaterial color="#a99b83" roughness={.48} metalness={.12} /></mesh>
    <mesh position={[0, 1.02, 0]}><torusGeometry args={[.28, .075, 12, 48, Math.PI]} /><meshStandardMaterial color="#c9b58f" roughness={.38} /></mesh>
    <mesh position={[-.88, .52, 0]} rotation={[0, 0, -.25]}><boxGeometry args={[.58, .13, .14]} /><meshStandardMaterial color="#b7a88e" /></mesh>
    <mesh position={[.88, .52, 0]} rotation={[0, 0, .25]}><boxGeometry args={[.58, .13, .14]} /><meshStandardMaterial color="#b7a88e" /></mesh>
    <mesh position={[0, -.98, 0]}><boxGeometry args={[1.45, .12, .17]} /><meshStandardMaterial color="#81745f" /></mesh>
  </group>;
}
