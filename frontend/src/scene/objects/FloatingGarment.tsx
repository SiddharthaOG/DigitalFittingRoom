import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getPageScrollProgress } from "../../hooks/pageScrollProgress";

function makeFabricTextures(): [THREE.DataTexture, THREE.DataTexture] {
  const size = 256;
  const colorPixels = new Uint8Array(size * size * 4);
  const bumpPixels = new Uint8Array(size * size * 4);
  let seed = 1729;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >>> 24) - 128) * 0.13;
      const weave = ((x % 4) === 0 ? 5 : 0) + ((y % 4) === 0 ? 4 : 0);
      const index = (y * size + x) * 4;
      colorPixels[index] = Math.max(0, Math.min(255, 182 + grain + weave));
      colorPixels[index + 1] = Math.max(0, Math.min(255, 161 + grain + weave));
      colorPixels[index + 2] = Math.max(0, Math.min(255, 128 + grain + weave));
      colorPixels[index + 3] = 255;

      const fibre = 128 + grain * 1.6 + weave * 1.5;
      const value = Math.max(0, Math.min(255, fibre));
      bumpPixels[index] = value;
      bumpPixels[index + 1] = value;
      bumpPixels[index + 2] = value;
      bumpPixels[index + 3] = 255;
    }
  }

  const color = new THREE.DataTexture(colorPixels, size, size, THREE.RGBAFormat);
  color.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.DataTexture(bumpPixels, size, size, THREE.RGBAFormat);
  for (const texture of [color, bump]) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 3);
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
  }
  return [color, bump];
}

export function FloatingGarment() {
  const group = useRef<THREE.Group>(null);
  const [fabricMap, fabricBump] = useMemo(makeFabricTextures, []);

  const shirt = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.42, 1.02);
    shape.quadraticCurveTo(-0.58, 1.02, -0.79, 0.86);
    shape.lineTo(-1.08, 0.43);
    shape.quadraticCurveTo(-1.1, 0.38, -1.04, 0.34);
    shape.lineTo(-0.77, 0.19);
    shape.lineTo(-0.59, 0.54);
    shape.lineTo(-0.55, -0.76);
    shape.quadraticCurveTo(0, -0.86, 0.55, -0.76);
    shape.lineTo(0.59, 0.54);
    shape.lineTo(0.77, 0.19);
    shape.lineTo(1.04, 0.34);
    shape.quadraticCurveTo(1.1, 0.38, 1.08, 0.43);
    shape.lineTo(0.79, 0.86);
    shape.quadraticCurveTo(0.58, 1.02, 0.42, 1.02);
    shape.quadraticCurveTo(0, 1.08, -0.42, 1.02);
    shape.closePath();

    const neck = new THREE.Path();
    neck.absellipse(0, 0.99, 0.19, 0.095, 0, Math.PI * 2, true, 0);
    shape.holes.push(neck);
    return shape;
  }, []);

  useFrame(() => {
    if (!group.current) return;
    const exit = THREE.MathUtils.smoothstep(getPageScrollProgress(), 0.08, 0.2);
    group.current.position.set(THREE.MathUtils.lerp(1.72, 5.2, exit), 0.05, 0.15);
    group.current.rotation.set(0, -0.08, 0.006);
    group.current.scale.setScalar(0.92 * (1 - exit * 0.12));
  });

  return (
    <group ref={group} position={[1.72, 0.05, 0.15]} scale={0.92}>
      <mesh castShadow receiveShadow>
        <extrudeGeometry args={[shirt, { depth: 0.16, steps: 1, bevelEnabled: true, bevelSegments: 5, bevelSize: 0.035, bevelThickness: 0.035, curveSegments: 24 }]} />
        <meshPhysicalMaterial
          map={fabricMap}
          roughnessMap={fabricBump}
          bumpMap={fabricBump}
          color="#ffffff"
          roughness={0.94}
          metalness={0}
          bumpScale={0.034}
          clearcoat={0.015}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0.99, 0.1]}>
        <torusGeometry args={[0.19, 0.025, 8, 48]} />
        <meshStandardMaterial color="#aa997d" roughness={0.92} />
      </mesh>
      <mesh position={[0, -0.72, 0.09]}>
        <boxGeometry args={[0.9, 0.012, 0.008]} />
        <meshBasicMaterial color="#8f8065" transparent opacity={0.22} />
      </mesh>
      <mesh position={[0, 1.13, -0.01]}>
        <boxGeometry args={[1.18, 0.025, 0.035]} />
        <meshStandardMaterial color="#81745f" roughness={0.65} metalness={0.08} />
      </mesh>
      <mesh position={[0, 1.22, -0.01]}>
        <cylinderGeometry args={[0.012, 0.012, 0.17, 12]} />
        <meshStandardMaterial color="#81745f" roughness={0.65} metalness={0.08} />
      </mesh>
      <mesh position={[0, 1.31, -0.01]} rotation={[0, 0, Math.PI]}>
        <torusGeometry args={[0.11, 0.012, 8, 32, Math.PI]} />
        <meshStandardMaterial color="#81745f" roughness={0.65} metalness={0.08} />
      </mesh>
    </group>
  );
}
