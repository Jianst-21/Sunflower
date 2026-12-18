import * as THREE from 'three';

export interface BotanicalShaderUniforms {
  uTime: { value: number };
  uPhaseProgress: { value: number };
  uReducedMotion: { value: number };
  uQuadScale: { value: number };
  uAtlas: { value: THREE.Texture };
}

export const BOTANICAL_VERTEX_SHADER = /* glsl */ `
attribute vec3 aStartPos;
attribute vec3 aTargetPos;
attribute vec4 aOrient;
attribute vec4 aUvRect;
attribute vec3 aColor;
attribute vec4 aMeta;

uniform float uTime;
uniform float uPhaseProgress;
uniform float uReducedMotion;
uniform float uQuadScale;

varying vec2 vUv;
varying vec3 vColor;
varying float vArrival;
varying float vDepthFade;
varying float vPartType;

const float PI = 3.14159265;
const float BASE_WIDTH = 0.24;
const float BASE_HEIGHT = 0.092;

vec3 rotateByQuat(vec3 v, vec4 q) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

void main() {
  float reduced = step(0.5, uReducedMotion);
  float motionScale = 1.0 - reduced;

  float bloomDelay = clamp(aMeta.y, 0.0, 1.0);
  float edge0 = bloomDelay * 0.62;
  float edge1 = max(edge0 + 0.001, min(1.0, edge0 + 0.34));
  float rawArrival = smoothstep(edge0, edge1, uPhaseProgress);
  float arrival = mix(rawArrival, 1.0, reduced);

  vec3 toTarget = aTargetPos - aStartPos;
  vec3 basePos = mix(aStartPos, aTargetPos, arrival);

  float swirlArc = sin(arrival * PI);
  float swirlSign = mod(aMeta.x + aMeta.y * 13.7, 2.0) < 1.0 ? 1.0 : -1.0;
  vec3 radial = vec3(-basePos.z, 0.0, basePos.x);
  float radialLenSq = dot(radial, radial);
  vec3 swirlDir = radialLenSq > 1e-4 ? radial * inversesqrt(radialLenSq) : vec3(1.0, 0.0, 0.0);
  float swirlAmp = swirlArc * (0.28 + length(toTarget) * 0.019) * motionScale;
  vec3 swirlOffset = (swirlDir * swirlSign + vec3(0.0, 0.22, 0.0)) * swirlAmp;

  float swayWeight = aMeta.z;
  float swayPhase = aTargetPos.x * 1.15 + aTargetPos.y * 0.85 + aTargetPos.z * 0.95;
  float breezePrimary = sin(uTime * 0.95 + swayPhase) * 0.032;
  float breezeSecondary = cos(uTime * 1.62 + swayPhase * 1.43) * 0.014;
  float verticalBreath = sin(uTime * 0.72 + aTargetPos.x * 0.7 - aTargetPos.z * 0.6) * 0.012;
  vec3 swayOffset = vec3(
    breezePrimary + breezeSecondary,
    verticalBreath,
    breezeSecondary * 0.85 - breezePrimary * 0.45
  ) * (swayWeight * arrival * motionScale);

  float qLenSq = dot(aOrient, aOrient);
  vec4 safeQuat = qLenSq > 1e-6 ? aOrient * inversesqrt(qLenSq) : vec4(0.0, 0.0, 0.0, 1.0);

  float instanceScale = max(0.01, aMeta.w);
  float arriveScale = mix(0.45, 1.0, arrival);
  vec3 localCorner = vec3(
    position.xy * vec2(BASE_WIDTH, BASE_HEIGHT) * instanceScale * uQuadScale * arriveScale,
    0.0
  );
  vec3 rotatedCorner = rotateByQuat(localCorner, safeQuat);

  vec3 worldPos = basePos + swirlOffset + swayOffset + rotatedCorner;
  vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  vUv = aUvRect.xy + uv * aUvRect.zw;
  vColor = aColor;
  vArrival = arrival;
  vPartType = aMeta.x;
  vDepthFade = clamp(1.18 - (-mvPosition.z) * 0.055, 0.42, 1.0);
}
`;

export const BOTANICAL_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uAtlas;

varying vec2 vUv;
varying vec3 vColor;
varying float vArrival;
varying float vDepthFade;
varying float vPartType;

void main() {
  vec4 texel = texture2D(uAtlas, vUv);
  float glyphAlpha = texel.a;
  if (glyphAlpha < 0.04) {
    discard;
  }

  float core = smoothstep(0.32, 0.92, glyphAlpha);
  float halo = smoothstep(0.04, 0.55, glyphAlpha);

  // Give center (0), petals (1), and butterfly (5) a subtle warm highlight over foliage/wrap (2-4).
  float isLuminousPart = 1.0 - step(1.5, vPartType) * step(vPartType, 4.5);
  float warmBoost = mix(0.98, 1.12, isLuminousPart);
  vec3 highlightTint = mix(vColor, vec3(1.0, 0.96, 0.88), 0.12 * core * isLuminousPart);
  vec3 rgb = highlightTint * (warmBoost * (0.76 + 0.28 * core)) + vColor * halo * 0.10;

  float arrivalFade = mix(0.28, 1.0, vArrival);
  float alpha = clamp(glyphAlpha * arrivalFade * vDepthFade * (0.78 + 0.18 * core), 0.0, 0.94);

  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), alpha);
}
`;

export function createBotanicalShaderMaterial(
  texture: THREE.Texture,
  reducedMotion: boolean,
  quadScale = 1.0,
): THREE.ShaderMaterial {
  const safeQuadScale =
    Number.isFinite(quadScale) && quadScale > 0 ? quadScale : 1.0;

  const uniforms: BotanicalShaderUniforms & Record<string, THREE.IUniform<unknown>> = {
    uTime: { value: 0 },
    uPhaseProgress: { value: reducedMotion ? 1 : 0 },
    uReducedMotion: { value: reducedMotion ? 1 : 0 },
    uQuadScale: { value: safeQuadScale },
    uAtlas: { value: texture },
  };

  return new THREE.ShaderMaterial({
    vertexShader: BOTANICAL_VERTEX_SHADER,
    fragmentShader: BOTANICAL_FRAGMENT_SHADER,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}
