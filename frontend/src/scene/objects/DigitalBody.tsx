import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { MeshSurfaceSampler } from "three/addons/math/MeshSurfaceSampler.js";
import { useGLTF } from "@react-three/drei";

const COUNT = 50000;
const vertexShader = `
  attribute vec3 aTarget;
  attribute float aSeed;
  uniform float uProgress;
  uniform float uTime;
  uniform vec2 uMouse;
  uniform float uMouseActive;
  varying float vAlpha;
  varying float vDepth;
  void main() {
    float t = smoothstep(0.0, 1.0, uProgress);
    vec3 p = mix(position, aTarget, t);
    p += vec3(sin(uTime * 0.42 + aSeed * 31.0), cos(uTime * 0.34 + aSeed * 19.0), sin(uTime * 0.28 + aSeed * 13.0)) * (0.006 + (1.0 - t) * 0.035);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    vec4 projected = projectionMatrix * mvPosition;
    vec2 ndc = projected.xy / projected.w;
    vec2 delta = ndc - uMouse;
    float distanceToPointer = length(delta);
    float influence = exp(-distanceToPointer * distanceToPointer * 95.0) * uMouseActive;
    float pulse = 0.72 + 0.28 * sin(uTime * 5.0 - distanceToPointer * 24.0);
    vec2 direction = normalize(delta + vec2(0.0001));
    projected.xy += direction * influence * pulse * 0.075 * projected.w;
    gl_Position = projected;
    float size = mix(1.0, 2.15, t) * (0.85 + 0.3 * aSeed);
    gl_PointSize = clamp(size * (300.0 / -mvPosition.z), 1.0, 5.0);
    vAlpha = mix(0.3, 0.96, t);
    vDepth = clamp((-mvPosition.z - 2.0) / 8.0, 0.0, 1.0);
  }
`;
const fragmentShader = `
  varying float vAlpha;
  varying float vDepth;
  void main() {
    vec2 point = gl_PointCoord - 0.5;
    float radius = length(point);
    float alpha = 1.0 - smoothstep(0.22, 0.5, radius);
    if (alpha < 0.02) discard;
    vec3 color = mix(vec3(0.68, 0.34, 0.28), vec3(0.43, 0.44, 0.40), vDepth);
    gl_FragColor = vec4(color, alpha * vAlpha);
  }
`;

function DigitalBody({ mobile, viewportRef }: { mobile: boolean; viewportRef: RefObject<HTMLDivElement | null> }) {
  const { scene } = useGLTF("/models/human-body.glb");
  const pointsRef = useRef<THREE.Points>(null);
  const progressRef = useRef(0);
  const mouseRef = useRef(new THREE.Vector2(10, 10));
  const activeRef = useRef(0);
  const reducedMotion = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const baseScale = mobile ? 0.72 : 1;

  const geometry = useMemo(() => {
    const source = scene.clone(true);
    source.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    source.traverse((object) => {
      if (object instanceof THREE.Mesh && object.geometry) meshes.push(object);
    });
    const samplerMesh = meshes[0];
    if (!samplerMesh) throw new Error("Human body asset contains no mesh.");
    const sampler = new MeshSurfaceSampler(samplerMesh).build();
    const bounds = new THREE.Box3().setFromObject(source);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const scale = 2.55 / size.y;
    const targets = new Float32Array(COUNT * 3);
    const origins = new Float32Array(COUNT * 3);
    const seeds = new Float32Array(COUNT);
    const sampled = new THREE.Vector3();
    for (let i = 0; i < COUNT; i += 1) {
      sampler.sample(sampled);
      sampled.applyMatrix4(samplerMesh.matrixWorld);
      const offset = i * 3;
      targets[offset] = (sampled.x - center.x) * scale;
      targets[offset + 1] = (sampled.y - center.y) * scale;
      targets[offset + 2] = (sampled.z - center.z) * scale;
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.65 + Math.random() * 1.5;
      origins[offset] = Math.cos(angle) * radius;
      origins[offset + 1] = (Math.random() - 0.5) * 3.4;
      origins[offset + 2] = (Math.random() - 0.5) * 1.8;
      seeds[i] = Math.random();
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.BufferAttribute(origins, 3));
    result.setAttribute("aTarget", new THREE.BufferAttribute(targets, 3));
    result.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    result.computeBoundingSphere();
    return result;
  }, [scene]);

  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    uniforms: {
      uProgress: { value: 0 }, uTime: { value: 0 },
      uMouse: { value: new THREE.Vector2(10, 10) }, uMouseActive: { value: 0 },
    },
  }), []);

  useEffect(() => {
    const onProgress = (event: Event) => { if (!reducedMotion) progressRef.current = (event as CustomEvent<number>).detail; };
    const viewport = viewportRef.current;
    const onPointer = (event: PointerEvent) => {
      if (reducedMotion || !viewport) return;
      const bounds = viewport.getBoundingClientRect();
      mouseRef.current.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -(((event.clientY - bounds.top) / bounds.height) * 2 - 1));
      activeRef.current = 1;
    };
    const onLeave = () => { activeRef.current = 0; };
    if (reducedMotion) { progressRef.current = 1; material.uniforms.uProgress.value = 1; }
    window.addEventListener("dfr:story-progress", onProgress);
    viewport?.addEventListener("pointermove", onPointer, { passive: true });
    viewport?.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
    return () => {
      window.removeEventListener("dfr:story-progress", onProgress);
      viewport?.removeEventListener("pointermove", onPointer);
      viewport?.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
    };
  }, [reducedMotion, material, viewportRef]);

  useFrame((state, delta) => {
    material.uniforms.uProgress.value = THREE.MathUtils.damp(material.uniforms.uProgress.value, THREE.MathUtils.clamp((progressRef.current - 0.28) / 0.4, 0, 1), 3.2, delta);
    material.uniforms.uTime.value = reducedMotion ? 0 : state.clock.elapsedTime;
    (material.uniforms.uMouse.value as THREE.Vector2).lerp(mouseRef.current, 0.18);
    material.uniforms.uMouseActive.value = reducedMotion ? 0 : THREE.MathUtils.damp(material.uniforms.uMouseActive.value, activeRef.current, 4, delta);
    if (pointsRef.current) {
      const reveal = THREE.MathUtils.smoothstep(progressRef.current, 0.28, 0.48);
      pointsRef.current.visible = reducedMotion || progressRef.current > 0.25;
      pointsRef.current.scale.setScalar(baseScale * (0.96 + reveal * 0.04));
      pointsRef.current.rotation.y = reducedMotion ? 0 : Math.sin(state.clock.elapsedTime * 0.12) * 0.055;
    }
  });

  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  return <points ref={pointsRef} geometry={geometry} material={material} position={[0, -0.04, 0]} />;
}
useGLTF.preload("/models/human-body.glb");
export { DigitalBody };
