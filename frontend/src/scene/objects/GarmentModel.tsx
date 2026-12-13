import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import gsap from "gsap";

type Props = { mobile: boolean };

export function GarmentModel({ mobile }: Props) {
  const group = useRef<THREE.Group>(null);
  const { scene } = useGLTF("/models/tshirt-hanger.glb");
  const progressRef = useRef(0);
  const velocityRef = useRef(0);
  const flutterRef = useRef(0);
  const lastProgress = useRef({ value: 0, time: 0 });
  const viewOpacity = useRef(1);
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

    const textureSize = 512;
    const roughnessData = new Uint8Array(textureSize * textureSize * 4);
    const bumpData = new Uint8Array(textureSize * textureSize * 4);
    for (let y = 0; y < textureSize; y += 1) {
      for (let x = 0; x < textureSize; x += 1) {
        const index = (y * textureSize + x) * 4;
        const warp = Math.sin((x / 8) * Math.PI * 2) * 5.2;
        const weft = Math.sin((y / 8) * Math.PI * 2) * 5.2;
        const crossings = Math.sin((x + y) * 0.19) * 1.8 + Math.sin((x - y) * 0.11) * 1.2;
        const fibre = Math.sin(x * 0.73 + y * 0.17) * 1.4 + Math.sin(y * 0.61 - x * 0.13) * 1.3;
        const roughness = THREE.MathUtils.clamp(238 + warp * 0.45 + weft * 0.45 + crossings, 0, 255);
        const relief = THREE.MathUtils.clamp(128 + warp + weft + crossings + fibre, 0, 255);
        for (let channel = 0; channel < 3; channel += 1) { roughnessData[index + channel] = roughness; bumpData[index + channel] = relief; }
        roughnessData[index + 3] = 255; bumpData[index + 3] = 255;
      }
    }
    const makeFabricTexture = (data: Uint8Array) => {
      const texture = new THREE.DataTexture(data, textureSize, textureSize, THREE.RGBAFormat);
      texture.wrapS = THREE.RepeatWrapping; texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(4, 5);
      texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.generateMipmaps = true; texture.colorSpace = THREE.NoColorSpace; texture.needsUpdate = true;
      return texture;
    };
    const roughnessMap = makeFabricTexture(roughnessData);
    const fabricBumpMap = makeFabricTexture(bumpData);
    clone.userData.fabricRoughnessMap = roughnessMap;
    clone.userData.fabricBumpMap = fabricBumpMap;

    clone.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry = object.geometry.clone();
      object.castShadow = true;
      object.receiveShadow = true;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      const refined = materials.map((source) => {
        const material = source.clone();
        material.transparent = false;
        material.opacity = 1;
        material.side = THREE.DoubleSide;
        material.depthWrite = true;
        if (material instanceof THREE.MeshStandardMaterial) {
          if (material.normalMap) material.normalScale.set(0.72, 0.72);
          material.roughnessMap = roughnessMap;
          material.bumpMap = fabricBumpMap;
          material.bumpScale = 0.006;
          material.roughness = 0.85;
          material.metalness = 0;
          material.envMapIntensity = 0.8;
          material.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader.replace(
              "#include <begin_vertex>",
              `#include <begin_vertex>
float fabricFold = sin(position.y * 13.0 + position.x * 4.5) * sin(position.x * 8.0 - position.z * 5.0);
transformed += normal * fabricFold * 0.0009;`,
            );
          };
          material.customProgramCacheKey = () => "dfr-subtle-fabric-fold-v1";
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
    const onViewOpacity = (event: Event) => {
      viewOpacity.current = THREE.MathUtils.clamp((event as CustomEvent<number>).detail, 0, 1);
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
    window.addEventListener("dfr:garment-opacity", onViewOpacity);
    window.addEventListener("dfr:palette", onPalette);
    return () => {
      window.removeEventListener("dfr:story-progress", onProgress);
      window.removeEventListener("dfr:garment-opacity", onViewOpacity);
      window.removeEventListener("dfr:palette", onPalette);
      garment.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
        object.geometry.dispose();
      });
      (garment.userData.fabricRoughnessMap as THREE.DataTexture | undefined)?.dispose();
      (garment.userData.fabricBumpMap as THREE.DataTexture | undefined)?.dispose();
    };
  }, [garment]);

  useFrame((state, delta) => {
    if (!group.current) return;
    const progress = progressRef.current;
    const fade = viewOpacity.current;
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
      materials.forEach((material) => { material.opacity = 1; });
    });
  });

  return <group ref={group} position={[0, 0.02, 0]}><primitive object={garment} /></group>;
}

useGLTF.preload("/models/tshirt-hanger.glb");
