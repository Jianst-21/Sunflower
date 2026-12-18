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

  float partType = aMeta.x;
  float bloomDelay = clamp(aMeta.y, 0.0, 1.0);
  float hNorm = clamp((aTargetPos.y + 2.55) / 3.25, 0.0, 1.0);
  float radialOut = clamp(length(aTargetPos.xz) / 1.45, 0.0, 1.0);

  // Strict sequential build windows:
  // Stem/Wrap (2, 4): 0.00 -> 0.42 (strictly bottom to top)
  // Leaves (3): 0.05 -> 0.48 (sprout outward as stem grows past each node)
  // Bud/Center (0): 0.41 -> 0.57 (weaves spirally only after stem reaches the top)
  // Petals (1): 0.55 -> 0.86 (unfurl sequentially inner-to-outer, petal by petal)
  // Butterfly (5): 0.78 -> 0.89 (arrives last beside the completed bouquet)
  float edge0 = 0.0;
  float windowSpan = 0.075;

  if (partType > 1.5 && partType < 2.5) {
    edge0 = hNorm * 0.34;
    windowSpan = 0.075;
  } else if (partType > 3.5 && partType < 4.5) {
    edge0 = hNorm * 0.34;
    windowSpan = 0.075;
  } else if (partType > 2.5 && partType < 3.5) {
    edge0 = hNorm * 0.30 + 0.05 + radialOut * 0.07;
    windowSpan = 0.075;
  } else if (partType < 0.5) {
    float budSeq = clamp(bloomDelay / 0.22, 0.0, 1.0);
    edge0 = 0.41 + budSeq * 0.10;
    windowSpan = 0.06;
  } else if (partType > 4.5) {
    float flySeq = clamp((bloomDelay - 0.85) / 0.13, 0.0, 1.0);
    edge0 = 0.78 + flySeq * 0.05;
    windowSpan = 0.065;
  } else {
    float petalSeq = clamp((bloomDelay - 0.42) / 0.54, 0.0, 1.0);
    float angSeq = (atan(aTargetPos.z, aTargetPos.x) + PI) / (2.0 * PI);
    edge0 = 0.50 + petalSeq * 0.20 + angSeq * 0.025;
    windowSpan = 0.075;
  }

  float edge1 = max(edge0 + 0.001, min(1.0, edge0 + windowSpan));
  float rawArrival = smoothstep(edge0, edge1, uPhaseProgress);
  float arrival = mix(rawArrival, 1.0, reduced);
  float eased = 1.0 - pow(1.0 - arrival, 3.0);

  // Physical 3D petal blooming (mekar): petals form folded upward around the bud axis,
  // then physically hinge and open outward layer-by-layer into full bloom.
  float isPetal = step(0.5, partType) * step(partType, 1.5);
  float petalLayer = clamp((bloomDelay - 0.42) / 0.54, 0.0, 1.0);
  float openStart = 0.57 + petalLayer * 0.13;
  float openEnd = min(0.92, openStart + 0.20);
  float rawOpen = smoothstep(openStart, openEnd, uPhaseProgress);
  float openEase = mix(1.0 - pow(1.0 - rawOpen, 3.0), 1.0, reduced);
  float foldAngle = isPetal * (1.0 - openEase) * (0.95 + 0.25 * petalLayer) * motionScale;

  vec3 bloomPivot = vec3(0.0, 0.78, 0.0);
  vec3 relFromPivot = aTargetPos - bloomPivot;
  vec2 horizVec = relFromPivot.xz;
  float horizLenSq = dot(horizVec, horizVec);
  vec2 outXZ = horizLenSq > 1e-4 ? horizVec * inversesqrt(horizLenSq) : vec2(1.0, 0.0);
  // Axis = cross(outDir, up) folds outward petals upward & inward into a closed bud for +foldAngle.
  vec3 foldAxis = vec3(-outXZ.y, 0.0, outXZ.x);
  float halfFold = foldAngle * 0.5;
  vec4 foldQuat = vec4(foldAxis * sin(halfFold), cos(halfFold));

  vec3 foldedRel = rotateByQuat(relFromPivot, foldQuat);
  float radialTuck = mix(1.0, mix(0.56, 1.0, openEase), isPetal * motionScale);
  vec3 bloomedTarget = bloomPivot + vec3(foldedRel.x * radialTuck, foldedRel.y, foldedRel.z * radialTuck);

  // Organic local unfolding origin (words weave out smoothly near the growing tip/bud)
  vec3 tuckedOrigin = vec3(bloomedTarget.x * 0.22, bloomedTarget.y - 0.30, bloomedTarget.z * 0.22);
  if (partType > 4.5) {
    tuckedOrigin = bloomedTarget + vec3(-0.65, 0.45, -0.35);
  }
  vec3 organicOrigin = tuckedOrigin + (aStartPos - aTargetPos) * 0.03;
  vec3 basePos = mix(organicOrigin, bloomedTarget, eased);

  float swirlArc = sin(eased * PI);
  float swirlSign = mod(partType + bloomDelay * 13.7, 2.0) < 1.0 ? 1.0 : -1.0;
  vec3 radial = vec3(-bloomedTarget.z, 0.0, bloomedTarget.x);
  float radialLenSq = dot(radial, radial);
  vec3 swirlDir = radialLenSq > 1e-4 ? radial * inversesqrt(radialLenSq) : vec3(1.0, 0.0, 0.0);
  float swirlAmp = swirlArc * 0.14 * motionScale;
  vec3 swirlOffset = (swirlDir * swirlSign + vec3(0.0, 0.07, 0.0)) * swirlAmp;

  float swayWeight = aMeta.z;
  float swayPhase = aTargetPos.x * 1.15 + aTargetPos.y * 0.85 + aTargetPos.z * 0.95;
  float breezePrimary = sin(uTime * 0.95 + swayPhase) * 0.032;
  float breezeSecondary = cos(uTime * 1.62 + swayPhase * 1.43) * 0.014;
  float verticalBreath = sin(uTime * 0.72 + aTargetPos.x * 0.7 - aTargetPos.z * 0.6) * 0.012;
  vec3 swayOffset = vec3(
    breezePrimary + breezeSecondary,
    verticalBreath,
    breezeSecondary * 0.85 - breezePrimary * 0.45
  ) * (swayWeight * eased * motionScale);

  float qLenSq = dot(aOrient, aOrient);
  vec4 safeQuat = qLenSq > 1e-6 ? aOrient * inversesqrt(qLenSq) : vec4(0.0, 0.0, 0.0, 1.0);

  float instanceScale = max(0.01, aMeta.w);
  float arriveScale = mix(0.22, 1.0, eased);
  vec2 quadPos = position.xy * vec2(BASE_WIDTH, BASE_HEIGHT) * instanceScale * uQuadScale * arriveScale;

  // Rotational petal/leaf unfolding as each word writes itself into place.
  float unfoldAngle = (1.0 - eased) * 1.15 * motionScale;
  float cosU = cos(unfoldAngle);
  float sinU = sin(unfoldAngle);
  vec3 localCorner = vec3(
    quadPos.x,
    quadPos.y * cosU,
    quadPos.y * sinU
  );
  vec3 rotatedCorner = rotateByQuat(rotateByQuat(localCorner, safeQuat), foldQuat);

  vec3 worldPos = basePos + swirlOffset + swayOffset + rotatedCorner;
  vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  vUv = aUvRect.xy + uv * aUvRect.zw;
  vColor = aColor;
  vArrival = arrival;
  vPartType = partType;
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
  if (vArrival <= 0.005) {
    discard;
  }

  vec4 texel = texture2D(uAtlas, vUv);
  float glyphAlpha = texel.a;
  if (glyphAlpha < 0.04) {
    discard;
  }

  float core = smoothstep(0.32, 0.92, glyphAlpha);
  float halo = smoothstep(0.04, 0.55, glyphAlpha);

  // Give center (0), petals (1), and butterfly (5) a subtle warm highlight over foliage/wrap (2-4),
  // plus a soft living birth shimmer right along the active growing wave.
  float isLuminousPart = 1.0 - step(1.5, vPartType) * step(vPartType, 4.5);
  float birthGlow = sin(clamp(vArrival, 0.0, 1.0) * 3.14159265);
  float warmBoost = mix(0.98, 1.14, isLuminousPart) + birthGlow * 0.24;
  vec3 shimmerTint = mix(vColor, vec3(1.0, 0.96, 0.88), 0.14 * core * isLuminousPart + 0.30 * birthGlow);
  vec3 rgb = shimmerTint * (warmBoost * (0.76 + 0.28 * core)) + vColor * halo * (0.10 + 0.14 * birthGlow);

  float arrivalFade = smoothstep(0.0, 0.35, vArrival);
  float alpha = clamp(glyphAlpha * arrivalFade * vDepthFade * (0.80 + 0.16 * core), 0.0, 0.94);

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
