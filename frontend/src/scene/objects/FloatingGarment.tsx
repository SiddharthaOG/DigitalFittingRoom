import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useScroll } from "@react-three/drei";
import * as THREE from "three";

export function FloatingGarment() {
  const group = useRef<THREE.Group>(null);
  const scroll = useScroll();

  const jacket = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.43, 0.98);
    shape.quadraticCurveTo(-0.68, 0.91, -0.82, 0.58);
    shape.lineTo(-0.68, 0.39);
    shape.lineTo(-0.58, 0.48);
    shape.lineTo(-0.54, -0.68);
    shape.quadraticCurveTo(0, -0.83, 0.54, -0.68);
    shape.lineTo(0.58, 0.48);
    shape.lineTo(0.68, 0.39);
    shape.lineTo(0.82, 0.58);
    shape.quadraticCurveTo(0.68, 0.91, 0.43, 0.98);
    shape.quadraticCurveTo(0, 1.08, -0.43, 0.98);
    return shape;
  }, []);

  const lapelLeft = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.43, 0.98);
    shape.lineTo(-0.08, 0.66);
    shape.lineTo(-0.24, 0.34);
    shape.lineTo(-0.53, 0.74);
    shape.closePath();
    return shape;
  }, []);
  const lapelRight = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0.43, 0.98);
    shape.lineTo(0.08, 0.66);
    shape.lineTo(0.24, 0.34);
    shape.lineTo(0.53, 0.74);
    shape.closePath();
    return shape;
  }, []);

  useFrame(({ clock }) => {
    if (!group.current) return;
    const progress = THREE.MathUtils.smoothstep(scroll.offset, 0.08, 0.52);
    group.current.position.set(
      THREE.MathUtils.lerp(-2.35, -3.75, progress),
      0.12 + Math.sin(clock.elapsedTime * 0.42) * 0.035,
      0.1,
    );
    group.current.rotation.set(
      Math.sin(clock.elapsedTime * 0.22) * 0.012,
      -0.12 + Math.sin(clock.elapsedTime * 0.16) * 0.035,
      Math.sin(clock.elapsedTime * 0.3) * 0.012,
    );
  });

  return (
    <group ref={group} position={[-2.35, 0.12, 0.1]} scale={0.76}>
      <mesh position={[0, 0, -0.075]}>
        <extrudeGeometry args={[jacket, { depth: 0.12, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.025, bevelThickness: 0.025 }]} />
        <meshStandardMaterial color="#b8aa91" roughness={0.72} metalness={0.025} />
      </mesh>
      <mesh position={[0, 0, 0.058]}>
        <shapeGeometry args={[lapelLeft]} />
        <meshStandardMaterial color="#d0c2a9" roughness={0.78} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.058]}>
        <shapeGeometry args={[lapelRight]} />
        <meshStandardMaterial color="#c6b79d" roughness={0.78} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -0.12, 0.075]}>
        <boxGeometry args={[0.012, 1.03, 0.008]} />
        <meshBasicMaterial color="#766c5d" transparent opacity={0.5} />
      </mesh>
      {[-0.13, -0.34, -0.55].map((y) => (
        <mesh key={y} position={[0.08, y, 0.09]}>
          <sphereGeometry args={[0.025, 12, 12]} />
          <meshStandardMaterial color="#806b4d" metalness={0.62} roughness={0.32} />
        </mesh>
      ))}
      <mesh position={[0, 1.13, 0]} rotation={[0, 0, Math.PI]}>
        <torusGeometry args={[0.22, 0.018, 10, 48, Math.PI]} />
        <meshStandardMaterial color="#b69a6b" metalness={0.72} roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.09, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 0.13, 12]} />
        <meshStandardMaterial color="#b69a6b" metalness={0.72} roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.0, 0]}>
        <boxGeometry args={[1.1, 0.025, 0.035]} />
        <meshStandardMaterial color="#b69a6b" metalness={0.65} roughness={0.32} />
      </mesh>
    </group>
  );
}
