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

varying vec2 vQuadUv;
varying vec4 vUvRect;
varying vec3 vColor;
varying float vArrival;
varying float vOpenWave;
varying float vDepthFade;
varying float vPartType;

const float PI = 3.14159265;
// Slim calligraphic aspect (~3.75:1) matches TARGET_WORD_ASPECT and cuts overlap crowding by >2x.
const float BASE_WIDTH = 0.195;
const float BASE_HEIGHT = 0.052;

vec3 rotateByQuat(vec3 v, vec4 q) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

float smootherstep(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / max(0.0001, edge1 - edge0), 0.0, 1.0);
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

void main() {
  float reduced = step(0.5, uReducedMotion);
  float motionScale = 1.0 - reduced;

  float partType = aMeta.x;
  float bloomDelay = clamp(aMeta.y, 0.0, 1.0);
  float hNorm = clamp((aTargetPos.y + 2.55) / 3.25, 0.0, 1.0);
  float radialOut = clamp(length(aTargetPos.xz) / 1.45, 0.0, 1.0);

  // Strict 4-stage botanical growth:
  // 1. Stem & Wrap (2, 4): 0.00 -> 0.33 (strictly bottom to top)
  // 2. Leaves (3): 0.04 -> 0.35 (sprout smoothly outward as stem passes each node)
  // 3. Closed Bud (center 0 + folded petals 1): 0.34 -> 0.52 (entire closed teardrop bud forms first!)
  // 4. Physical Bloom / Mekar: petals peel and uncurl open across 0.52 -> 0.86 (watched from above!)
  // 5. Butterfly (5): 0.78 -> 0.88 (arrives gracefully beside the open bouquet)
  float edge0 = 0.0;
  float windowSpan = 0.065;

  if (partType > 1.5 && partType < 2.5) {
    edge0 = hNorm * 0.27;
    windowSpan = 0.065;
  } else if (partType > 3.5 && partType < 4.5) {
    edge0 = hNorm * 0.27;
    windowSpan = 0.065;
  } else if (partType > 2.5 && partType < 3.5) {
    edge0 = hNorm * 0.24 + 0.04 + radialOut * 0.06;
    windowSpan = 0.065;
  } else if (partType < 0.5) {
    float budSeq = clamp(bloomDelay / 0.22, 0.0, 1.0);
    edge0 = 0.33 + budSeq * 0.07;
    windowSpan = 0.055;
  } else if (partType > 4.5) {
    float flySeq = clamp((bloomDelay - 0.85) / 0.13, 0.0, 1.0);
    edge0 = 0.78 + flySeq * 0.045;
    windowSpan = 0.06;
  } else {
    float petalLayer = clamp((bloomDelay - 0.42) / 0.54, 0.0, 1.0);
    float angSeq = (atan(aTargetPos.z, aTargetPos.x) + PI) / (2.0 * PI);
    // All petals weave into the closed teardrop bud before blooming starts at 0.52.
    edge0 = 0.36 + petalLayer * 0.095 + angSeq * 0.015;
    windowSpan = 0.055;
  }

  float edge1 = max(edge0 + 0.001, min(1.0, edge0 + windowSpan));
  float rawArrival = smoothstep(edge0, edge1, uPhaseProgress);
  float arrival = mix(rawArrival, 1.0, reduced);
  float eased = 1.0 - pow(1.0 - arrival, 3.0);

  // Non-rigid organic 3D blooming (mekar):
  // Outer petals peel back first, followed by middle and inner whorls with progressive tip uncurling.
  float isPetal = step(0.5, partType) * step(partType, 1.5);
  float petalLayer = clamp((bloomDelay - 0.42) / 0.54, 0.0, 1.0);
  float outerFirst = 1.0 - petalLayer;
  float angRipple = 0.5 + 0.5 * sin(atan(aTargetPos.z, aTargetPos.x) * 3.0 + petalLayer * 4.2);

  float openStart = 0.52 + outerFirst * 0.12 + angRipple * 0.03;
  float openEnd = min(0.88, openStart + 0.21);
  float openEase = mix(smootherstep(openStart, openEnd, uPhaseProgress), 1.0, reduced);
  float closedAmt = isPetal * (1.0 - openEase) * motionScale;

  vec3 bloomPivot = vec3(0.0, 0.76, 0.0);
  vec3 rel = aTargetPos - bloomPivot;
  vec2 horizVec = rel.xz;
  float horizLenSq = dot(horizVec, horizVec);
  float horizR = sqrt(max(horizLenSq, 1e-6));
  float rNorm = clamp(horizR / 1.55, 0.0, 1.0);
  vec2 outXZ = horizLenSq > 1e-4 ? horizVec / horizR : vec2(1.0, 0.0);

  // Progressive radial bending: base stays anchored near calyx while petal body & tip curl upward/inward.
  float bendProfile = 0.32 + 0.68 * pow(rNorm, 1.15);
  float foldAngle = closedAmt * (1.08 + 0.28 * petalLayer) * bendProfile;
  // Axis = cross(outDir, up) folds outward petals upward & inward into a closed teardrop bud.
  vec3 foldAxis = vec3(-outXZ.y, 0.0, outXZ.x);
  float halfFold = foldAngle * 0.5;
  vec4 foldQuat = vec4(foldAxis * sin(halfFold), cos(halfFold));

  vec3 bentRel = rotateByQuat(rel, foldQuat);
  // Teardrop bud silhouette when closed: tighter horizontal pinch at the upper tips + graceful vertical lift.
  float tipPinch = mix(1.0, mix(0.30, 0.52, 1.0 - rNorm), closedAmt);
  float budLift = closedAmt * (0.24 * rNorm + 0.10 * petalLayer);
  // Subtle organic spiral twist as petals unfurl open.
  float openWave = sin(openEase * PI) * isPetal * motionScale;
  float twistAngle = openWave * 0.12 * (0.4 + 0.6 * rNorm);
  float cosT = cos(twistAngle);
  float sinT = sin(twistAngle);
  vec2 twistedXZ = vec2(
    bentRel.x * cosT - bentRel.z * sinT,
    bentRel.x * sinT + bentRel.z * cosT
  ) * tipPinch;
  vec3 bloomedTarget = bloomPivot + vec3(twistedXZ.x, bentRel.y + budLift, twistedXZ.y);

  // Gentle local weave-in near the growing tip so words appear organically without noisy cloud clutter.
  vec3 tuckedOrigin = vec3(bloomedTarget.x * 0.35, bloomedTarget.y - 0.22, bloomedTarget.z * 0.35);
  if (partType > 4.5) {
    tuckedOrigin = bloomedTarget + vec3(-0.65, 0.45, -0.35);
  }
  vec3 organicOrigin = tuckedOrigin + (aStartPos - aTargetPos) * 0.02;
  vec3 basePos = mix(organicOrigin, bloomedTarget, eased);

  float swayWeight = aMeta.z;
  float swayPhase = aTargetPos.x * 1.15 + aTargetPos.y * 0.85 + aTargetPos.z * 0.95;
  float breezePrimary = sin(uTime * 0.9 + swayPhase) * 0.028;
  float breezeSecondary = cos(uTime * 1.55 + swayPhase * 1.43) * 0.012;
  float verticalBreath = sin(uTime * 0.68 + aTargetPos.x * 0.7 - aTargetPos.z * 0.6) * 0.01;
  vec3 swayOffset = vec3(
    breezePrimary + breezeSecondary,
    verticalBreath,
    breezeSecondary * 0.85 - breezePrimary * 0.45
  ) * (swayWeight * eased * motionScale);

  float qLenSq = dot(aOrient, aOrient);
  vec4 safeQuat = qLenSq > 1e-6 ? aOrient * inversesqrt(qLenSq) : vec4(0.0, 0.0, 0.0, 1.0);

  float instanceScale = max(0.01, aMeta.w);
  float arriveScale = mix(0.28, 1.0, eased);
  vec2 quadPos = position.xy * vec2(BASE_WIDTH, BASE_HEIGHT) * instanceScale * uQuadScale * arriveScale;

  float unfoldAngle = (1.0 - eased) * 0.95 * motionScale;
  float cosU = cos(unfoldAngle);
  float sinU = sin(unfoldAngle);
  vec3 localCorner = vec3(
    quadPos.x,
    quadPos.y * cosU,
    quadPos.y * sinU
  );
  vec3 rotatedCorner = rotateByQuat(rotateByQuat(localCorner, safeQuat), foldQuat);

  vec3 worldPos = basePos + swayOffset + rotatedCorner;
  vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  vQuadUv = uv;
  vUvRect = aUvRect;
  vColor = aColor;
  vArrival = arrival;
  vOpenWave = openWave;
  vPartType = partType;
  vDepthFade = clamp(1.16 - (-mvPosition.z) * 0.05, 0.48, 1.0);
}
`;

export const BOTANICAL_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uAtlas;

varying vec2 vQuadUv;
varying vec4 vUvRect;
varying vec3 vColor;
varying float vArrival;
varying float vOpenWave;
varying float vDepthFade;
varying float vPartType;

void main() {
  if (vArrival <= 0.005) {
    discard;
  }

  // Flip horizontal UV on backfaces so curved petal words never read mirrored backwards.
  vec2 cellUv = gl_FrontFacing ? vQuadUv : vec2(1.0 - vQuadUv.x, vQuadUv.y);
  vec2 sampleUv = vUvRect.xy + cellUv * vUvRect.zw;

  vec4 texel = texture2D(uAtlas, sampleUv);
  float glyphAlpha = texel.a;
  if (glyphAlpha < 0.16) {
    discard;
  }

  float crispGlyph = smoothstep(0.16, 0.72, glyphAlpha);
  float core = smoothstep(0.36, 0.88, glyphAlpha);

  // Subtle luminous highlight on petals/bud/butterfly plus soft shimmer as petals bloom open.
  float isLuminousPart = 1.0 - step(1.5, vPartType) * step(vPartType, 4.5);
  float birthGlow = sin(clamp(vArrival, 0.0, 1.0) * 3.14159265);
  float shimmer = clamp(birthGlow * 0.22 + vOpenWave * 0.16, 0.0, 0.35);

  float warmBoost = mix(0.98, 1.12, isLuminousPart) + shimmer * 0.35;
  vec3 tint = mix(vColor, vec3(1.0, 0.97, 0.90), 0.12 * core * isLuminousPart + 0.28 * shimmer);
  vec3 rgb = tint * (warmBoost * (0.80 + 0.24 * core));

  float arrivalFade = smoothstep(0.0, 0.32, vArrival);
  float alpha = clamp(crispGlyph * arrivalFade * vDepthFade * 0.88, 0.0, 0.92);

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
    uniforms,
    vertexShader: BOTANICAL_VERTEX_SHADER,
    fragmentShader: BOTANICAL_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}
