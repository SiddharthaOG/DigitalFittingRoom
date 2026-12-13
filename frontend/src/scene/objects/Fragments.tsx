import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useScroll } from "@react-three/drei";
import * as THREE from "three";

export function Fragments() {
  const group = useRef<THREE.Group>(null);
  const scroll = useScroll();
  const pieces = useMemo(() => Array.from({ length: 22 }, (_, i) => ({
    position: [Math.sin(i * 2.4) * (1.7 + (i % 3) * .3), Math.cos(i * 1.7) * (1.4 + (i % 4) * .22), -1.2 - (i % 5) * .38] as [number, number, number],
    rotation: [i * .21, i * .37, i * .13] as [number, number, number],
    scale: .08 + (i % 4) * .035,
  })), []);

  useFrame((_, delta) => {
    if (!group.current) return;
    const progress = THREE.MathUtils.smoothstep((scroll.offset - .2) / .3, 0, 1);
    group.current.children.forEach((child, index) => {
      const [x, y, z] = pieces[index].position;
      const spread = 1 - progress * .76;
      child.position.set(x * spread, y * spread, z + progress * .35);
      child.rotation.y += delta * .09;
    });
  });

  return <group ref={group}>
    {pieces.map((piece, i) => <mesh key={i} position={piece.position} rotation={piece.rotation} scale={piece.scale}>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color={i % 3 === 0 ? "#bda77f" : "#69756d"} metalness={.58} roughness={.34} wireframe={i % 4 === 0} />
    </mesh>)}
  </group>;
}
