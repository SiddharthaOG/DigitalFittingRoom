import { useEffect, useMemo, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import * as THREE from "three";
import { MeshSurfaceSampler, mergeBufferGeometries } from "three-stdlib";

gsap.registerPlugin(ScrollTrigger);

const POINT_COUNT = 50_000;
const GARMENT_URL = "/models/garment.glb";
const BODY_URL = "/models/body.glb";

const vertexShader = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform vec3 uMouse;
  attribute vec3 bodyPos;

  void main() {
    vec3 garmentPos = position;
    vec3 pos = mix(garmentPos, bodyPos, uProgress);

    pos.y += sin(uTime * 1.4 + garmentPos.x * 4.0 + bodyPos.y * 2.0) * 0.025;

    vec2 awayFromMouse = pos.xy - uMouse.xy;
    float mouseDistance = length(awayFromMouse);
    float repel = (1.0 - smoothstep(0.0, 0.55, mouseDistance)) * 0.18;
    pos.xy += normalize(awayFromMouse + vec2(0.0001)) * repel;

    vec4 viewPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = mix(2.0, 4.0, uProgress);
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;

    float glow = 1.0 - smoothstep(0.08, 0.5, d);
    gl_FragColor = vec4(uColor, glow * 0.9);
  }
`;

function sampleModelSurface(model: THREE.Group): Float32Array {
  model.updateMatrixWorld(true);
  const geometries: THREE.BufferGeometry[] = [];

  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;

    const transformed = object.geometry.index
      ? object.geometry.toNonIndexed()
      : object.geometry.clone();
    const positionOnly = new THREE.BufferGeometry();
    positionOnly.setAttribute("position", transformed.getAttribute("position").clone());
    positionOnly.applyMatrix4(object.matrixWorld);
    geometries.push(positionOnly);
    transformed.dispose();
  });

  const merged = mergeBufferGeometries(geometries, false);
  geometries.forEach((geometry) => geometry.dispose());
  if (!merged) throw new Error("The model does not contain sampleable mesh geometry.");

  merged.center();
  merged.computeBoundingBox();
  const size = merged.boundingBox?.getSize(new THREE.Vector3());
  if (!size || size.y === 0) {
    merged.dispose();
    throw new Error("The model has invalid surface bounds.");
  }

  const scale = 2.75 / size.y;
  merged.scale(scale, scale, scale);

  const sampler = new MeshSurfaceSampler(new THREE.Mesh(merged)).build();
  const positions = new Float32Array(POINT_COUNT * 3);
  const point = new THREE.Vector3();

  for (let index = 0; index < POINT_COUNT; index += 1) {
    sampler.sample(point);
    point.toArray(positions, index * 3);
  }

  merged.dispose();
  return positions;
}

type MorphSystemProps = {
  color: string;
  viewportRef: RefObject<HTMLDivElement | null>;
};

export function MorphSystem({ color, viewportRef }: MorphSystemProps) {
  const { scene: garmentScene } = useGLTF(GARMENT_URL);
  const { scene: bodyScene } = useGLTF(BODY_URL);
  const { camera } = useThree();

  const garmentPos = useMemo(() => sampleModelSurface(garmentScene), [garmentScene]);
  const bodyPos = useMemo(() => sampleModelSurface(bodyScene), [bodyScene]);

  const uniforms = useMemo(() => ({
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uColor: { value: new THREE.Color("#3A3631") },
    uMouse: { value: new THREE.Vector3(100, 100, 100) },
  }), []);

  const points = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(garmentPos, 3));
    geometry.setAttribute("bodyPos", new THREE.BufferAttribute(bodyPos, 3));

    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    const particleMesh = new THREE.Points(geometry, material);
    particleMesh.frustumCulled = false;
    particleMesh.userData.pointCount = POINT_COUNT;
    return particleMesh;
  }, [bodyPos, garmentPos, uniforms]);

  useEffect(() => {
    const target = new THREE.Color(color);
    const tween = gsap.to(uniforms.uColor.value, {
      r: target.r,
      g: target.g,
      b: target.b,
      duration: 0.8,
      ease: "power2.out",
      overwrite: true,
    });
    return () => { tween.kill(); };
  }, [color, uniforms]);

  useEffect(() => {
    const story = document.querySelector(".foundation-hero");
    if (!story) return;

    const tween = gsap.to(uniforms.uProgress, {
      value: 1,
      ease: "none",
      scrollTrigger: {
        trigger: story,
        start: "top top",
        end: "bottom bottom",
        scrub: 0.35,
        invalidateOnRefresh: true,
      },
    });

    return () => {
      tween.scrollTrigger?.kill();
      tween.kill();
    };
  }, [uniforms]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const projected = new THREE.Vector3();
    const hit = new THREE.Vector3();
    const direction = new THREE.Vector3();

    const handleMouseMove = (event: MouseEvent) => {
      const bounds = viewport.getBoundingClientRect();
      projected.set(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
        0.5,
      );
      projected.unproject(camera);
      direction.copy(projected).sub(camera.position).normalize();
      const distance = -camera.position.z / direction.z;
      hit.copy(camera.position).add(direction.multiplyScalar(distance));
      uniforms.uMouse.value.copy(hit);
    };
    const handleMouseLeave = () => uniforms.uMouse.value.set(100, 100, 100);

    viewport.addEventListener("mousemove", handleMouseMove, { passive: true });
    viewport.addEventListener("mouseleave", handleMouseLeave);
    return () => {
      viewport.removeEventListener("mousemove", handleMouseMove);
      viewport.removeEventListener("mouseleave", handleMouseLeave);
    };
  }, [camera, uniforms, viewportRef]);

  useEffect(() => () => {
    points.geometry.dispose();
    (points.material as THREE.Material).dispose();
  }, [points]);

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
  });

  return <primitive object={points} />;
}
