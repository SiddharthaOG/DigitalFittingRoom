export const solidDissolveNoise = /* glsl */ `
  float dfrDissolveHash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float dfrDissolveNoise(vec3 p) {
    vec3 cell = floor(p);
    vec3 local = fract(p);
    vec3 blend = local * local * (3.0 - 2.0 * local);
    return mix(
      mix(
        mix(dfrDissolveHash(cell), dfrDissolveHash(cell + vec3(1.0, 0.0, 0.0)), blend.x),
        mix(dfrDissolveHash(cell + vec3(0.0, 1.0, 0.0)), dfrDissolveHash(cell + vec3(1.0, 1.0, 0.0)), blend.x),
        blend.y
      ),
      mix(
        mix(dfrDissolveHash(cell + vec3(0.0, 0.0, 1.0)), dfrDissolveHash(cell + vec3(1.0, 0.0, 0.0)), blend.x),
        mix(dfrDissolveHash(cell + vec3(0.0, 1.0, 1.0)), dfrDissolveHash(cell + vec3(1.0, 1.0, 1.0)), blend.x),
        blend.y
      ),
      blend.z
    );
  }
`;

const simplexNoise = /* glsl */ `
  vec3 dfrMod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 dfrMod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 dfrPermute(vec4 x) { return dfrMod289(((x * 34.0) + 1.0) * x); }
  vec4 dfrTaylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float dfrSimplex(vec3 v) {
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
    i = dfrMod289(i);
    vec4 p = dfrPermute(dfrPermute(dfrPermute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0))
      + i.x + vec4(0.0, i1.x, i2.x, 1.0));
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
    vec4 norm = dfrTaylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }
`;

export const particleVertexShader = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec2 uMouse;

  attribute vec3 bodyPos;
  attribute vec3 bodyNormal;

  varying float vShade;
  varying float vRim;
  varying float vSeed;
  varying float vReveal;
  varying float vHuman;

  ${simplexNoise}

  void main() {
    vec3 garmentPos = position;
    float travel = smoothstep(0.35, 0.94, uProgress);
    float scatterPhase = clamp((uProgress - 0.35) / 0.65, 0.0, 1.0);
    float burst = sin(scatterPhase * 3.14159265);
    float emergence = sin(clamp(uProgress / 0.35, 0.0, 1.0) * 3.14159265);
    float seed = fract(sin(dot(garmentPos, vec3(12.9898, 78.233, 37.719))) * 43758.5453);

    vec3 pos = mix(garmentPos, bodyPos, travel);
    vec3 noisePosition = garmentPos * 1.35 + vec3(seed * 2.0);
    vec3 turbulence = vec3(
      dfrSimplex(noisePosition + vec3(0.0, uTime * 0.11, 0.0)),
      dfrSimplex(noisePosition + vec3(4.7, seed, uTime * 0.10)),
      dfrSimplex(noisePosition + vec3(uTime * 0.09, 8.3, seed))
    );
    vec3 outward = normalize(normal * 0.75 + garmentPos * vec3(0.3, 0.12, 0.4) + vec3(0.0001));
    pos += (outward * 0.48 + turbulence * 0.64) * burst;
    pos += normal * emergence * (0.018 + seed * 0.024);

    float settled = smoothstep(0.72, 1.0, uProgress);
    pos.y += sin(uTime * 0.72 + bodyPos.y * 2.2 + seed * 2.0) * 0.007 * settled;
    pos.x += uMouse.x * 0.045 * (0.35 + settled * 0.65);
    pos.y += uMouse.y * 0.025 * settled;

    vec3 surfaceNormal = normalize(mix(normal, bodyNormal, travel));
    vec3 viewNormal = normalize(normalMatrix * surfaceNormal);
    vShade = 0.72 + 0.52 * max(dot(viewNormal, normalize(vec3(-0.45, 0.65, 1.0))), 0.0);
    vShade *= 0.96 + seed * 0.08;
    vRim = pow(1.0 - abs(viewNormal.z), 2.0);
    vSeed = seed;
    vReveal = smoothstep(0.015, 0.20, uProgress);
    vHuman = settled;

    vec4 viewPosition = modelViewMatrix * vec4(pos, 1.0);
    float pointSize = mix(1.85, 2.25, smoothstep(0.25, 1.0, uProgress));
    gl_PointSize = pointSize * uPixelRatio * clamp(5.0 / -viewPosition.z, 0.72, 1.55);
    gl_Position = projectionMatrix * viewPosition;
  }
`;

export const particleFragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uRimColor;

  varying float vShade;
  varying float vRim;
  varying float vSeed;
  varying float vReveal;
  varying float vHuman;

  void main() {
    float distanceToCenter = length(gl_PointCoord - vec2(0.5));
    if (distanceToCenter > 0.5) discard;

    float edge = 1.0 - smoothstep(0.44, 0.5, distanceToCenter);
    float alpha = vReveal * edge * 0.98;
    if (alpha < 0.025) discard;

    // Lift dark colours only for the burgundy surface study; the selected hue
    // remains intact and identical to the solid material in Act I.
    vec3 readableInk = mix(uColor, vec3(0.56, 0.45, 0.34), 0.26 * vHuman);
    vec3 ink = readableInk * (vShade + 0.32) + uRimColor * vRim * 0.24;
    ink *= 0.98 + vSeed * 0.04;

    gl_FragColor = vec4(ink, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
