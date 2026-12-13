import { Suspense, useEffect, useMemo, useRef, type RefObject } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, PerspectiveCamera, View, useGLTF } from "@react-three/drei";
import * as THREE from "three";

const GARMENT_URL = "/models/tshirt-hanger.glb";
const DEFAULT_GARMENT_COLOR = "#3A3631";

type GarmentProps = {
  color: string;
};

function Garment({ color }: GarmentProps) {
  const groupRef = useRef<THREE.Group>(null);
  const { scene } = useGLTF(GARMENT_URL);

  const material = useMemo(
    () => new THREE.MeshStandardMaterial({
      color: DEFAULT_GARMENT_COLOR,
      roughness: 0.85,
      metalness: 0.1,
    }),
    [],
  );

  const garment = useMemo(() => {
    const clone = scene.clone(true);

    clone.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.material = material;
      object.castShadow = true;
      object.receiveShadow = true;
    });

    const bounds = new THREE.Box3().setFromObject(clone);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const scale = 2.6 / size.y;

    clone.scale.setScalar(scale);
    clone.position.set(
      -center.x * scale,
      -center.y * scale,
      -center.z * scale,
    );

    return clone;
  }, [material, scene]);

  useEffect(() => {
    material.color.set(color);
  }, [color, material]);

  useEffect(() => () => material.dispose(), [material]);

  useFrame((_, delta) => {
    if (groupRef.current) groupRef.current.rotation.y += delta * 0.12;
  });

  return (
    <group ref={groupRef} rotation={[0, -0.3, 0]}>
      <primitive object={garment} />
    </group>
  );
}

type GarmentViewProps = {
  viewportRef: RefObject<HTMLDivElement | null>;
  color: string;
};

export function GarmentView({ viewportRef, color }: GarmentViewProps) {
  return (
    <Canvas
      aria-hidden="true"
      shadows
      dpr={[1, 2]}
      camera={{ position: [0, 0, 5], fov: 35 }}
      gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 0,
      }}
    >
      <View track={viewportRef as RefObject<HTMLElement>} frames={Infinity}>
        <PerspectiveCamera makeDefault position={[0, 0, 5]} fov={35} />
        <ambientLight intensity={0.65} color="#fff3e4" />
        <directionalLight position={[5, 5, 5]} intensity={2} castShadow />
        <spotLight position={[-5, 5, -5]} intensity={3} color="#d4a373" />

        <Suspense fallback={null}>
          <Garment color={color} />
          <ContactShadows
            position={[0, -1.4, 0]}
            opacity={0.45}
            scale={4}
            blur={2.5}
            far={4}
            resolution={512}
            color="#302820"
          />
        </Suspense>
      </View>
      <View.Port />
    </Canvas>
  );
}

useGLTF.preload(GARMENT_URL);
