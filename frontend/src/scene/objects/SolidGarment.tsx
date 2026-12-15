import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import gsap from "gsap";
import * as THREE from "three";
import { solidDissolveNoise } from "../shaders/morphShaders";

type SolidGarmentProps = {
  model: THREE.Group;
  color: string;
  progress: THREE.IUniform<number>;
  mouse: THREE.IUniform<THREE.Vector2>;
  reducedMotion: boolean;
};

export function SolidGarment({ model, color, progress, mouse, reducedMotion }: SolidGarmentProps) {
  const tilt = useRef<THREE.Group>(null);
  const spinner = useRef<THREE.Group>(null);
  const initialColor = useRef(color);

  const materials = useMemo(() => {
    const created: THREE.MeshStandardMaterial[] = [];

    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
      const refined = sourceMaterials.map((source) => {
        const material = source instanceof THREE.MeshStandardMaterial
          ? source.clone()
          : new THREE.MeshStandardMaterial();

        material.color.set(initialColor.current);
        material.emissive.set(initialColor.current);
        material.emissiveIntensity = 0.035;
        material.map = null;
        material.roughness = 0.86;
        material.metalness = 0.04;
        material.opacity = 1;
        material.transparent = false;
        material.depthWrite = true;
        material.side = THREE.DoubleSide;
        material.envMapIntensity = 0.8;
        material.onBeforeCompile = (shader) => {
          shader.uniforms.uProgress = progress;
          shader.vertexShader = `uniform float uProgress;\nvarying vec3 vDfrLocalPosition;\n${shader.vertexShader}`;
          shader.vertexShader = shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            vDfrLocalPosition = position;
            float dfrLift = smoothstep(0.0, 0.35, uProgress);
            transformed += objectNormal * sin(position.y * 18.0 + position.x * 9.0) * dfrLift * 0.022;`,
          );
          shader.fragmentShader = `
            uniform float uProgress;
            varying vec3 vDfrLocalPosition;
            ${solidDissolveNoise}
            ${shader.fragmentShader}
          `;
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <color_fragment>",
            `#include <color_fragment>
            float dfrDissolve = smoothstep(0.0, 0.35, uProgress);
            float dfrGrain = dfrDissolveNoise(vDfrLocalPosition * 16.0);
            float dfrFeather = smoothstep(dfrDissolve - 0.16, dfrDissolve + 0.16, dfrGrain);
            diffuseColor.a *= mix(1.0, dfrFeather, smoothstep(0.0, 0.08, uProgress)) * (1.0 - smoothstep(0.24, 0.35, uProgress));`,
          );
        };
        material.customProgramCacheKey = () => "dfr-solid-alpha-dissolve-v2";
        created.push(material);
        return material;
      });

      object.material = Array.isArray(object.material) ? refined : refined[0];
      object.castShadow = true;
      object.receiveShadow = true;
    });

    return created;
  }, [model, progress]);

  useEffect(() => {
    const target = new THREE.Color(color);
    const tweens = materials.flatMap((material) => [
      gsap.to(material.color, { r: target.r, g: target.g, b: target.b, duration: 0.75, ease: "power2.out", overwrite: true, onUpdate: () => { if (import.meta.env.DEV) document.documentElement.dataset.dfrSolidGarmentColor = material.color.getHexString(); } }),
      gsap.to(material.emissive, { r: target.r, g: target.g, b: target.b, duration: 0.75, ease: "power2.out", overwrite: true }),
    ]);
    return () => tweens.forEach((tween) => tween.kill());
  }, [color, materials]);

  useEffect(() => () => {
    materials.forEach((material) => material.dispose());
  }, [materials]);

  useFrame((state, delta) => {
    const value = THREE.MathUtils.clamp(progress.value, 0, 1);
    if (tilt.current) {
      tilt.current.visible = value < 0.355;
      tilt.current.rotation.x = THREE.MathUtils.damp(tilt.current.rotation.x, mouse.value.y * -0.09, 4, delta);
      tilt.current.rotation.z = THREE.MathUtils.damp(tilt.current.rotation.z, mouse.value.x * -0.055, 4, delta);
    }
    if (spinner.current) {
      spinner.current.rotation.y = reducedMotion ? mouse.value.x * 0.18 : state.clock.elapsedTime * 0.16 + mouse.value.x * 0.18;
    }

    materials.forEach((material) => {
      const transparent = value > 0.001;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
      }
      material.depthWrite = !transparent;
    });
  });

  return (
    <group ref={tilt} name="solid-garment">
      <group ref={spinner}><primitive object={model} /></group>
    </group>
  );
}
