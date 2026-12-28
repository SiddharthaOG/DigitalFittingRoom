import { useEffect, useRef } from "react";
import * as THREE from "three";

type EditorialContourCanvasProps = {
  reducedMotion: boolean;
};

const vertexShader = `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const fragmentShader = `
precision highp float;

uniform float uTime;
uniform float uScroll;
uniform float uMotion;
uniform vec2 uResolution;
uniform vec2 uPointer;
uniform vec2 uPointerVel;
uniform float uPointerActive;
uniform vec3 uInkColor;
uniform vec3 uAccentColor;

varying vec2 vUv;

// Analytical screen-space anti-aliased iso-contour line (sharp at any DPR).
float contourLine(float field, float freq, float thicknessPx) {
  float scaled = field * freq;
  float dist = abs(fract(scaled - 0.5) - 0.5);
  float grad = max(fwidth(scaled), 0.0001);
  return 1.0 - smoothstep(0.0, thicknessPx, dist / grad);
}

// Single razor-thin editorial hairline using screen-space derivatives.
float singleHairline(float dist, float thicknessPx) {
  float grad = max(fwidth(dist), 0.0001);
  return 1.0 - smoothstep(0.0, thicknessPx, abs(dist) / grad);
}

void main() {
  vec2 res = max(uResolution, vec2(1.0));
  float aspect = res.x / res.y;

  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  vec2 ptr = (uPointer - 0.5) * vec2(aspect, 1.0);

  // Scroll-driven vertical drift synced smoothly via Lenis.
  float scrollDrift = uScroll * 0.62;

  // Wide, silky pointer wake (no tight thumbprint dent).
  vec2 delta = p - ptr;
  float dist = length(delta);
  float radius = 0.54;
  float falloff = exp(-(dist * dist) / (radius * radius * 0.48));
  float wake = falloff * uPointerActive * uMotion;

  vec2 dir = dist > 0.0001 ? (delta / dist) : vec2(0.0);
  vec2 warped = p;
  warped -= dir * wake * 0.052;
  warped -= uPointerVel * falloff * uPointerActive * 0.14 * uMotion;

  // Draped fabric pattern-making flow along an oblique tailoring axis.
  float t = uTime * 0.14 * uMotion;
  vec2 q = vec2(
    warped.x * 0.90 + warped.y * 0.38,
    warped.y * 0.94 - warped.x * 0.24 + scrollDrift
  );

  float field = q.y * 1.12;
  field += 0.30 * sin(q.x * 1.55 + t * 0.85 + sin(q.y * 1.05 - t * 0.42) * 0.62);
  field += 0.15 * sin(q.x * 2.75 - q.y * 1.30 - t * 0.58);
  field += 0.07 * cos(q.x * 0.88 + q.y * 2.05 + t * 0.44);
  field += wake * 0.078 * sin(dist * 9.0 - uTime * 2.0);

  // Low-density primary drape contours + whisper-fine secondary echo.
  float primaryRibbon = contourLine(field, 3.4, 1.25);
  float echoRibbon = contourLine(field + 0.14, 3.4, 0.85) * 0.38;

  // Slanted atelier tailoring hairlines (subtle Monument-inspired framing).
  float slantA = (p.x * 0.36 + p.y) - 0.18 + scrollDrift * 0.16;
  float slantB = (p.x * 0.36 + p.y) + 0.52 + scrollDrift * 0.10;
  float slantC = (p.x * 0.36 - p.y) + 0.44 - scrollDrift * 0.08;
  float hairlines = max(
    max(singleHairline(slantA, 1.1) * 0.48, singleHairline(slantB, 0.95) * 0.34),
    singleHairline(slantC, 0.9) * 0.22
  );

  float lines = max(max(primaryRibbon, echoRibbon), hairlines);

  // Soft editorial quiet-zone mask keeping central typography effortless to read.
  vec2 focal = vec2(-0.08 * aspect, 0.02);
  float centerDist = length((p - focal) / vec2(0.54 * aspect, 0.66));
  float quietMask = mix(0.20, 1.0, smoothstep(0.16, 0.96, centerDist));

  // Soft top/bottom vignette so edges melt cleanly into the paper.
  float edgeFade = smoothstep(-0.56, -0.28, vUv.y - 0.5) * (1.0 - smoothstep(0.30, 0.56, vUv.y - 0.5));

  float warmMix = clamp(wake * 0.88, 0.0, 1.0);
  vec3 strokeColor = mix(uInkColor, uAccentColor, warmMix * 0.82);

  float lineAlpha = lines * (0.095 + warmMix * 0.055) * quietMask * (0.42 + 0.58 * edgeFade);
  float glowAlpha = wake * 0.018 * quietMask;
  float alpha = min(lineAlpha + glowAlpha, 0.20);

  if (alpha < 0.002) discard;
  vec3 finalColor = mix(strokeColor, uAccentColor, (glowAlpha / max(alpha, 0.0001)) * 0.5);
  gl_FragColor = vec4(finalColor, alpha);
}
`;

/**
 * Fullscreen analytical SDF contour-ribbon & slanted hairline WebGL layer.
 * Uses a single 2-triangle quad, fwidth() sub-pixel anti-aliasing, and
 * frame-rate-independent exponential damping synced to Lenis scroll.
 */
export function EditorialContourCanvas({ reducedMotion }: EditorialContourCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
      });
    } catch {
      canvas.dataset.webglReady = "false";
      return;
    }

    canvas.dataset.webglReady = "true";
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const isCoarse = window.matchMedia("(pointer: coarse)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2));

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geometry = new THREE.PlaneGeometry(2, 2);

    const pointer = new THREE.Vector2(0.5, 0.5);
    const pointerTarget = new THREE.Vector2(0.5, 0.5);
    const pointerVel = new THREE.Vector2(0, 0);
    const prevPointer = new THREE.Vector2(0.5, 0.5);

    const uniforms = {
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uMotion: { value: reducedMotion ? 0 : 1 },
      uResolution: { value: new THREE.Vector2(window.innerWidth, Math.max(1, window.innerHeight)) },
      uPointer: { value: pointer },
      uPointerVel: { value: pointerVel },
      uPointerActive: { value: 0 },
      uInkColor: { value: new THREE.Color("#24231f") },
      uAccentColor: { value: new THREE.Color("#8d3d35") },
    };

    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });

    const quad = new THREE.Mesh(geometry, material);
    scene.add(quad);

    let pageVisible = !document.hidden;
    let pointerInside = false;
    let scrollTarget = 0;
    let scrollCurrent = 0;
    let frameId = 0;
    let lastFrame = 0;
    let elapsed = 0;
    let disposed = false;

    const readScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollTarget = Math.max(0, Math.min(1, (window.scrollY || 0) / maxScroll));
    };

    const resize = () => {
      const width = Math.max(1, window.innerWidth);
      const height = Math.max(1, window.innerHeight);
      renderer.setSize(width, height, false);
      uniforms.uResolution.value.set(width, height);
      readScroll();
      if (reducedMotion) {
        uniforms.uScroll.value = scrollTarget;
        renderer.render(scene, camera);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pointerTarget.set(
        event.clientX / Math.max(1, window.innerWidth),
        1 - event.clientY / Math.max(1, window.innerHeight),
      );
      pointerInside = true;
    };

    const onPointerLeave = () => {
      pointerInside = false;
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      canvas.dataset.webglReady = "false";
      if (frameId) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
    };

    const onContextRestored = () => {
      canvas.dataset.webglReady = "true";
      if (reducedMotion) renderer.render(scene, camera);
      else scheduleFrame();
    };

    const onVisibility = () => {
      pageVisible = !document.hidden;
      if (pageVisible && !reducedMotion) {
        lastFrame = 0;
        scheduleFrame();
      } else if (frameId) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
    };

    const render = (timestamp: number) => {
      frameId = 0;
      if (disposed || !pageVisible) return;

      const delta = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.05) : 1 / 60;
      lastFrame = timestamp;
      elapsed += delta;

      const ptrEase = 1 - Math.exp(-delta * 5.2);
      const actEase = 1 - Math.exp(-delta * 3.6);
      const velEase = 1 - Math.exp(-delta * 7.2);
      const scrEase = 1 - Math.exp(-delta * 6.0);

      prevPointer.copy(pointer);
      pointer.lerp(pointerTarget, ptrEase);

      const vx = (pointer.x - prevPointer.x) / Math.max(delta, 0.008);
      const vy = (pointer.y - prevPointer.y) / Math.max(delta, 0.008);
      pointerVel.x += (Math.max(-1.2, Math.min(1.2, vx)) - pointerVel.x) * velEase;
      pointerVel.y += (Math.max(-1.2, Math.min(1.2, vy)) - pointerVel.y) * velEase;

      const targetActive = pointerInside ? 1 : 0;
      uniforms.uPointerActive.value += (targetActive - uniforms.uPointerActive.value) * actEase;

      scrollCurrent += (scrollTarget - scrollCurrent) * scrEase;
      uniforms.uScroll.value = scrollCurrent;
      uniforms.uTime.value = elapsed;

      renderer.render(scene, camera);
      scheduleFrame();
    };

    function scheduleFrame() {
      if (!reduceOrHidden() && !frameId) {
        frameId = window.requestAnimationFrame(render);
      }
    }

    function reduceOrHidden() {
      return reducedMotion || !pageVisible || disposed;
    }

    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    resize();
    if (!reducedMotion) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.addEventListener("pointerleave", onPointerLeave);
      window.addEventListener("scroll", readScroll, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("resize", resize, { passive: true });
      scheduleFrame();
    } else {
      renderer.render(scene, camera);
      window.addEventListener("resize", resize, { passive: true });
    }

    return () => {
      disposed = true;
      if (frameId) window.cancelAnimationFrame(frameId);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("scroll", readScroll);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      scene.remove(quad);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      canvas.dataset.webglReady = "false";
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-component="editorial-contour-webgl"
      className="editorial-contour-canvas"
    />
  );
}
