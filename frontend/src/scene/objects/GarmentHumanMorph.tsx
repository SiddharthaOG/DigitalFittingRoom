import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { MeshSurfaceSampler } from "three/addons/math/MeshSurfaceSampler.js";
import * as THREE from "three";
import gsap from "gsap";

const COUNT = 50_000;

const snoise = `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
`;

function sampleSurface(root: THREE.Object3D, garment: boolean) {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof THREE.Mesh && node.geometry?.attributes.position) meshes.push(node);
  });
  if (!meshes.length) throw new Error("Morph source asset has no sampleable mesh.");
  const mesh = meshes[0];
  const sampler = new MeshSurfaceSampler(mesh).build();
  const assetBounds = new THREE.Box3().setFromObject(root);
  const raw: THREE.Vector3[] = [];
  const point = new THREE.Vector3();
  const attempts = COUNT * (garment ? 16 : 2);
  for (let i = 0; i < attempts && raw.length < COUNT; i += 1) {
    sampler.sample(point);
    point.applyMatrix4(mesh.matrixWorld);
    if (garment) {
      const height = (point.y - assetBounds.min.y) / Math.max(assetBounds.max.y - assetBounds.min.y, 0.0001);
      // The source GLB combines the tee and its hanger in one mesh; discard the hanger's top rail.
      if (height > 0.78) continue;
    }
    raw.push(point.clone());
  }
  if (raw.length < COUNT) throw new Error("Could not sample enough points from the garment surface.");
  const bounds = new THREE.Box3().setFromPoints(raw);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const scale = (garment ? 1.82 : 2.48) / Math.max(size.y, 0.0001);
  const values = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i += 1) {
    const p = raw[i].sub(center).multiplyScalar(scale);
    values[i * 3] = p.x;
    values[i * 3 + 1] = p.y;
    values[i * 3 + 2] = p.z;
  }
  return values;
}

function makeMorphMaterial() {
  const uniforms = {
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uScrollVelocity: { value: 0 },
    uColorA: { value: new THREE.Color("#f4d8b5") },
    uColorB: { value: new THREE.Color("#fff4df") },
    uRimColor: { value: new THREE.Color("#d4a373") },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      uniform float uProgress;
      uniform float uTime;
      uniform float uScrollVelocity;
      varying float vSeed;
      varying vec3 vNormal;
      varying vec3 vViewDirection;
      varying vec3 vWorldPosition;
      void main() {
        vec3 sourcePosition = instanceMatrix[3].xyz;
        vec3 targetPosition = instanceColor * 5.0 - vec3(2.5);
        float seed = fract(sin(dot(sourcePosition, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float morph = smoothstep(0.0, 1.0, uProgress);
        float flutter = sin(uTime * 0.7 + seed * 31.0) * (0.006 + abs(uScrollVelocity) * 0.004);
        vec3 flow = vec3(cos(seed * 27.0 + uTime), flutter, sin(seed * 19.0 + uTime * 0.8)) * (0.008 * sin(morph * 3.14159));
        vec3 localPosition = position * (0.0028 + seed * 0.0016) + (targetPosition - sourcePosition) * morph + flow;
        vec4 worldPosition = modelMatrix * instanceMatrix * vec4(localPosition, 1.0);
        vec4 viewPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * viewPosition;
        vNormal = normalize(mat3(viewMatrix * modelMatrix * instanceMatrix) * normal);
        vViewDirection = normalize(-viewPosition.xyz);
        vWorldPosition = worldPosition.xyz;
        vSeed = seed;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uRimColor;
      varying float vSeed;
      varying vec3 vNormal;
      varying vec3 vViewDirection;
      varying vec3 vWorldPosition;
      ${snoise}
      void main() {
        float broadGrain = snoise(vWorldPosition * 18.0 + vec3(0.0, uTime * 0.12, vSeed));
        float fineGrain = snoise(vWorldPosition * 74.0 + vec3(vSeed * 5.0, uTime * 0.22, 0.0));
        float weave = smoothstep(-0.65, 0.75, broadGrain * 0.72 + fineGrain * 0.28);
        float filament = smoothstep(0.08, 0.92, abs(sin(vWorldPosition.y * 170.0 + broadGrain * 3.0)));
        float shimmer = 0.55 + weave * 0.32 + filament * 0.13;
        float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewDirection)), 0.0), 2.4);
        vec3 woven = mix(uColorA, uColorB, clamp(weave * 0.78 + filament * 0.22, 0.0, 1.0));
        vec3 color = woven * shimmer * 0.72 + uRimColor * rim * 0.42;
        float alpha = 0.24 + weave * 0.22 + rim * 0.16;
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
  return { material, uniforms };
}

export function GarmentHumanMorph({ mobile }: { mobile: boolean }) {
  const { scene: garmentScene } = useGLTF("/models/tshirt-hanger.glb");
  const { scene: humanScene } = useGLTF("/models/human-body.glb");
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const scrollVelocity = useRef(0);
  const lastProgress = useRef({ value: 0, time: 0 });
  const morph = useMemo(() => {
    const source = sampleSurface(garmentScene.clone(true), true);
    const target = sampleSurface(humanScene.clone(true), false);
    const geometry = new THREE.SphereGeometry(1, 4, 3);
    const { material, uniforms } = makeMorphMaterial();
    const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
    const targetEncoded = new Float32Array(COUNT * 3);
    const instance = new THREE.Object3D();
    for (let i = 0; i < COUNT; i += 1) {
      const offset = i * 3;
      instance.position.set(source[offset], source[offset + 1], source[offset + 2]);
      instance.scale.setScalar(1);
      instance.updateMatrix();
      mesh.setMatrixAt(i, instance.matrix);
      targetEncoded[offset] = (target[offset] + 2.5) / 5;
      targetEncoded[offset + 1] = (target[offset + 1] + 2.5) / 5;
      targetEncoded[offset + 2] = (target[offset + 2] + 2.5) / 5;
    }
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(targetEncoded, 3);
    mesh.instanceColor.setUsage(THREE.StaticDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return { geometry, material, uniforms, mesh };
  }, [garmentScene, humanScene]);

  useEffect(() => {
    const onProgress = (event: Event) => {
      const value = (event as CustomEvent<number>).detail;
      const now = performance.now();
      const elapsed = Math.max((now - lastProgress.current.time) / 1000, 0.016);
      scrollVelocity.current = THREE.MathUtils.clamp((value - lastProgress.current.value) / elapsed, -2, 2);
      lastProgress.current = { value, time: now };
      gsap.to(morph.uniforms.uProgress, { value: THREE.MathUtils.clamp(value, 0, 1), duration: 0.18, ease: "power2.out", overwrite: true });
    };
    const onPalette = (event: Event) => {
      const detail = (event as CustomEvent<{ a: string; b: string }>).detail;
      const a = new THREE.Color(detail.a);
      const b = new THREE.Color(detail.b);
      gsap.to(morph.uniforms.uColorA.value, { r: a.r, g: a.g, b: a.b, duration: 0.8, ease: "power2.out" });
      gsap.to(morph.uniforms.uColorB.value, { r: b.r, g: b.g, b: b.b, duration: 0.8, ease: "power2.out" });
    };
    window.addEventListener("dfr:morph-progress", onProgress);
    window.addEventListener("dfr:palette", onPalette);
    return () => {
      window.removeEventListener("dfr:morph-progress", onProgress);
      window.removeEventListener("dfr:palette", onPalette);
      morph.material.dispose();
      morph.geometry.dispose();
    };
  }, [morph]);

  useFrame((state, delta) => {
    morph.uniforms.uTime.value = state.clock.elapsedTime;
    morph.uniforms.uScrollVelocity.value = THREE.MathUtils.damp(morph.uniforms.uScrollVelocity.value, scrollVelocity.current, 4, delta);
    if (meshRef.current) {
      meshRef.current.scale.setScalar(mobile ? 1.05 : 1);
      meshRef.current.rotation.y = THREE.MathUtils.damp(meshRef.current.rotation.y, Math.sin(state.clock.elapsedTime * 0.12) * 0.035, 2.2, delta);
    }
  });

  return <primitive ref={meshRef} object={morph.mesh} position={[0, -0.02, 0]} />;
}

useGLTF.preload("/models/tshirt-hanger.glb");
useGLTF.preload("/models/human-body.glb");
