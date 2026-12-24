import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { solidDissolveNoise } from "../shaders/morphShaders";

const MOBILE_YAW_LIMIT = 0.35;

type SolidGarmentProps = {
  model: THREE.Group;
  color: THREE.Color;
  progress: THREE.IUniform<number>;
  mouse: THREE.IUniform<THREE.Vector2>;
  reducedMotion: boolean;
  boundedYaw?: boolean;
};

export function SolidGarment({ model, color, progress, mouse, reducedMotion, boundedYaw = false }: SolidGarmentProps) {
  const tilt = useRef<THREE.Group>(null);
  const spinner = useRef<THREE.Group>(null);

  const { sceneModel, materials } = useMemo(() => {
    const created: THREE.MeshStandardMaterial[] = [];
    const sceneModel = model.clone(true);

    sceneModel.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
      const refined = sourceMaterials.map((source) => {
        const material = source instanceof THREE.MeshStandardMaterial
          ? source.clone()
          : new THREE.MeshStandardMaterial();

        material.color.copy(color);
        material.emissive.copy(color);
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

    return { sceneModel, materials: created };
  }, [color, model, progress]);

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
      spinner.current.rotation.y = reducedMotion
        ? THREE.MathUtils.clamp(mouse.value.x * 0.18, -MOBILE_YAW_LIMIT, MOBILE_YAW_LIMIT)
        : boundedYaw
          ? THREE.MathUtils.clamp(Math.sin(state.clock.elapsedTime * 0.45) * 0.28 + mouse.value.x * 0.07, -MOBILE_YAW_LIMIT, MOBILE_YAW_LIMIT)
          : state.clock.elapsedTime * 0.16 + mouse.value.x * 0.18;
    }

    materials.forEach((material) => {
      material.color.copy(color);
      material.emissive.copy(color);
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
      <group ref={spinner}><primitive object={sceneModel} /></group>
    </group>
  );
}
