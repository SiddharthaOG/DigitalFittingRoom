import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useScroll } from "@react-three/drei";
import * as THREE from "three";

export function DigitalForm() {
  const form = useRef<THREE.Group>(null);
  const scroll = useScroll();

  useFrame(({ clock }) => {
    if (!form.current) return;
    const progress = scroll.offset;
    let x = -2;
    if (progress >= .2 && progress < .5) x = THREE.MathUtils.lerp(-2, 2, THREE.MathUtils.smoothstep((progress - .2) / .3, 0, 1));
    else if (progress >= .5 && progress < .8) x = THREE.MathUtils.lerp(2, -2, THREE.MathUtils.smoothstep((progress - .5) / .3, 0, 1));
    form.current.position.x = x;
    form.current.rotation.y = Math.sin(clock.elapsedTime * .18) * .08;
  });

  return <group ref={form} position={[-2, -.25, -1.15]}>
    <mesh position={[0, 1.2, 0]}><sphereGeometry args={[.34, 32, 32]} /><meshStandardMaterial color="#b5a78f" roughness={.42} metalness={.24} /></mesh>
    <mesh position={[0, .25, 0]}><capsuleGeometry args={[.48, 1.25, 8, 24]} /><meshStandardMaterial color="#777f78" roughness={.52} metalness={.18} wireframe /></mesh>
    {[-.62, .62].map((x) => <mesh key={x} position={[x, .18, 0]} rotation={[0, 0, x * .29]}>
      <capsuleGeometry args={[.12, 1.05, 6, 12]} /><meshStandardMaterial color="#b8a27e" roughness={.4} />
    </mesh>)}
    {[-.25, .25].map((x) => <mesh key={x} position={[x, -1.05, 0]}>
      <capsuleGeometry args={[.14, .95, 6, 12]} /><meshStandardMaterial color="#9c9d91" roughness={.46} />
    </mesh>)}
  </group>;
}
