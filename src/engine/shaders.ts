import * as THREE from 'three';
import {
  normalizeBloomCount,
  type BloomCount,
  type FlowerId,
} from '../flowers/types';

export type BloomMode = 0 | 1 | 2 | 3;

export function getBloomModeForFlower(
  flowerId: FlowerId,
  bloomCount: BloomCount = 1,
): BloomMode {
  if (normalizeBloomCount(flowerId, bloomCount) > 1) {
    return 3;
  }
  switch (flowerId) {
    case 'lily':
      return 1;
    case 'sunflower':
      return 2;
    case 'bouquet':
      return 3;
    case 'rose':
    case 'tulip':
    default:
      return 0;
  }
}

export interface BotanicalShaderUniforms {
  uTime: { value: number };
  uPhaseProgress: { value: number };
  uReducedMotion: { value: number };
  uQuadScale: { value: number };
  uBloomMode: { value: number };
  uAtlas: { value: THREE.Texture };
}

export const BOTANICAL_VERTEX_SHADER = /* glsl */ `
attribute vec3 aStartPos;
attribute vec3 aTargetPos;
attribute vec4 aOrient;
attribute vec4 aUvRect;
attribute vec3 aColor;
attribute vec4 aMeta;
attribute vec4 aBloomPivot;
attribute vec4 aBloomAxis;

uniform float uTime;
uniform float uPhaseProgress;
uniform float uReducedMotion;
uniform float uQuadScale;
uniform float uBloomMode;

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

// Lily head frame constants (matching src/flowers/lily.ts HEAD_CENTER & TILT_RAD = 0.36).
const vec3 LILY_HEAD_CENTER = vec3(0.0, 0.72, 0.05);
const float LILY_COS_TILT = 0.9358968;
const float LILY_SIN_TILT = 0.3522742;

// Sunflower head frame constants (matching src/flowers/sunflower.ts HEAD_CENTER & TILT_RAD = 0.56).
const vec3 SF_HEAD_CENTER = vec3(0.0, 0.84, 0.08);
const vec3 SF_FACE_NORMAL = vec3(0.0, 0.5311862, 0.8472551);

vec3 rotateByQuat(vec3 v, vec4 q) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

vec4 quatMul(vec4 a, vec4 b) {
  return vec4(
    a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz),
    a.w * b.w - dot(a.xyz, b.xyz)
  );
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

  bool isLilyMode = uBloomMode > 0.5 && uBloomMode < 1.5;
  bool isSunflowerMode = uBloomMode > 1.5 && uBloomMode < 2.5;
  bool isBouquetMode = uBloomMode > 2.5;

  float petalLayer = clamp((bloomDelay - 0.42) / 0.54, 0.0, 1.0);
  float angSeq = (atan(aTargetPos.z, aTargetPos.x) + PI) / (2.0 * PI);

  // Precompute Sunflower radial disc projection when active.
  vec3 sfRel = aTargetPos - SF_HEAD_CENTER;
  vec3 sfInPlane = sfRel - SF_FACE_NORMAL * dot(sfRel, SF_FACE_NORMAL);
  float sfPlaneR = length(sfInPlane);
  vec3 sfRadialDir = sfPlaneR > 1e-4 ? sfInPlane / sfPlaneR : vec3(1.0, 0.0, 0.0);
  float sfPetalV = clamp((sfPlaneR - 0.42) / 1.08, 0.0, 1.0);

  // Precompute per-bloom orthonormal local frame for Bouquet mini-flowers.
  vec3 bPivot = aBloomPivot.xyz;
  float bScale = max(0.05, aBloomPivot.w);
  float bAxisLenSq = dot(aBloomAxis.xyz, aBloomAxis.xyz);
  vec3 bAxis = bAxisLenSq > 1e-6 ? aBloomAxis.xyz * inversesqrt(bAxisLenSq) : vec3(0.0, 1.0, 0.0);
  float bStyle = aBloomAxis.w;
  bool bSubFold = bStyle < 0.5;
  bool bSubEnclosed = bStyle > 0.5 && bStyle < 1.5;
  bool bSubRadial = bStyle > 1.5;

  vec3 bRefUp = abs(bAxis.y) > 0.92 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
  vec3 bRight = normalize(cross(bRefUp, bAxis));
  vec3 bFwd = cross(bRight, bAxis);
  vec3 bDeltaLoc = (aTargetPos - bPivot) / bScale;
  vec3 bLoc = vec3(dot(bDeltaLoc, bRight), dot(bDeltaLoc, bAxis), dot(bDeltaLoc, bFwd));
  vec2 bHoriz = bLoc.xz;
  float bHorizR = length(bHoriz);
  vec2 bRadXZ = bHorizR > 1e-4 ? bHoriz / bHorizR : vec2(1.0, 0.0);
  vec3 bWorldRadDir = normalize(bRight * bRadXZ.x + bFwd * bRadXZ.y);
  float bSfPetalV = clamp((bHorizR - 0.30) / 0.68, 0.0, 1.0);

  // Strict 4-stage botanical growth adapted per species bloom mechanics:
  // 1. Stem & Wrap (2, 4): 0.00 -> 0.34 (bottom to top)
  // 2. Leaves (3): 0.04 -> 0.36 (sprout outward along stem)
  // 3. Center/Bud (0) & Petals (1): species-specific bud/emergence choreography
  // 4. Butterfly (5): 0.78 -> 0.88 (glides beside bouquet)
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
    if (isLilyMode || (isBouquetMode && bSubEnclosed)) {
      // Conceal Lily's yellow stamens completely inside the white bud until petals peel open.
      edge0 = 0.56 + budSeq * 0.12;
      windowSpan = 0.075;
    } else if (isSunflowerMode || (isBouquetMode && bSubRadial)) {
      // Seed disc spirals cleanly into place before ray petals radiate from its sides.
      edge0 = 0.33 + budSeq * 0.11;
      windowSpan = 0.06;
    } else {
      edge0 = 0.33 + budSeq * 0.07;
      windowSpan = 0.055;
    }
  } else if (partType > 4.5) {
    float flySeq = clamp((bloomDelay - 0.85) / 0.13, 0.0, 1.0);
    edge0 = 0.78 + flySeq * 0.045;
    windowSpan = 0.06;
  } else {
    if (isSunflowerMode) {
      // Ray petals emerge directly outward from the sides of the seed disc without bud folding.
      edge0 = 0.50 + sfPetalV * 0.22 + petalLayer * 0.055;
      windowSpan = 0.085;
    } else if (isBouquetMode && bSubRadial) {
      // Bouquet mini-sunflower petals emerge directly outward from each disc rim.
      edge0 = 0.50 + bSfPetalV * 0.22 + petalLayer * 0.055;
      windowSpan = 0.085;
    } else {
      // Rose, Tulip, Lily, and Bouquet mini-roses/mini-lily weave into closed buds before 0.52.
      edge0 = 0.36 + petalLayer * 0.095 + angSeq * 0.015;
      windowSpan = 0.055;
    }
  }

  float edge1 = max(edge0 + 0.001, min(1.0, edge0 + windowSpan));
  float rawArrival = smoothstep(edge0, edge1, uPhaseProgress);
  float arrival = mix(rawArrival, 1.0, reduced);
  float eased = 1.0 - pow(1.0 - arrival, 3.0);

  float isPetal = step(0.5, partType) * step(partType, 1.5);
  float isCenter = step(partType, 0.5);
  float isButterfly = step(4.5, partType);

  vec3 bloomedTarget = aTargetPos;
  vec4 foldQuat = vec4(0.0, 0.0, 0.0, 1.0);
  float openWave = 0.0;
  float budTipScale = 1.0;

  if (isLilyMode) {
    // Transform into Lily's tilted head-local coordinates (axis along +Y).
    vec3 d = aTargetPos - LILY_HEAD_CENTER;
    vec3 lilyLocal = vec3(
      d.x,
      d.y * LILY_COS_TILT + d.z * LILY_SIN_TILT,
      -d.y * LILY_SIN_TILT + d.z * LILY_COS_TILT
    );
    vec2 lHoriz = lilyLocal.xz;
    float lHorizR = length(lHoriz);
    vec2 lRadXZ = lHorizR > 1e-4 ? lHoriz / lHorizR : vec2(1.0, 0.0);

    if (isPetal > 0.5) {
      float sArc = length(vec3(lilyLocal.x, max(lilyLocal.y, 0.0), lilyLocal.z));
      float sNorm = clamp((sArc - 0.075) / 1.34, 0.0, 1.0);

      // Outer tepals and upper tips peel open first; inner whorl follows.
      float openStart = 0.52 + (1.0 - petalLayer) * 0.09 + (1.0 - sNorm) * 0.05;
      float openEnd = min(0.87, openStart + 0.21);
      float openEase = mix(smootherstep(openStart, openEnd, uPhaseProgress), 1.0, reduced);
      float closedAmt = (1.0 - openEase) * motionScale;

      // Sealed pointed teardrop bud silhouette completely enclosing the interior stamens.
      float budY = 0.02 + sNorm * 1.24;
      float budEnvelope = sin(pow(sNorm, 0.72) * PI);
      float budR = mix(0.068, 0.008, sNorm) + 0.215 * budEnvelope;

      float curR = mix(budR, lHorizR, openEase);
      float curY = mix(budY, lilyLocal.y, openEase) + sin(openEase * PI) * 0.12 * sNorm * motionScale;
      vec3 curLocal = vec3(lRadXZ.x * curR, curY, lRadXZ.y * curR);

      // Rotate back from Lily head-local frame into world space (+TILT_RAD around X).
      bloomedTarget = LILY_HEAD_CENTER + vec3(
        curLocal.x,
        curLocal.y * LILY_COS_TILT - curLocal.z * LILY_SIN_TILT,
        curLocal.y * LILY_SIN_TILT + curLocal.z * LILY_COS_TILT
      );

      // Align tepal word quads tangent to the sealed bud wall when closed.
      float openTilt = atan(lHorizR, max(lilyLocal.y, 0.01));
      float budTilt = mix(0.28, -0.22, sNorm);
      float lilyFoldAngle = closedAmt * clamp(openTilt - budTilt, 0.0, 1.75);
      vec3 localAxis = vec3(-lRadXZ.y, 0.0, lRadXZ.x);
      vec3 worldAxis = normalize(vec3(
        localAxis.x,
        localAxis.y * LILY_COS_TILT - localAxis.z * LILY_SIN_TILT,
        localAxis.y * LILY_SIN_TILT + localAxis.z * LILY_COS_TILT
      ));
      float halfFold = lilyFoldAngle * 0.5;
      foldQuat = vec4(worldAxis * sin(halfFold), cos(halfFold));

      // Keep the sealed bud apex finely tapered without frayed edge overhang.
      budTipScale = mix(1.0, mix(1.0, 0.55, smoothstep(0.68, 1.0, sNorm)), closedAmt);
      openWave = sin(openEase * PI) * motionScale;
    } else if (isCenter > 0.5) {
      // Stamens arch smoothly outward from inside the throat as the white bud peels open.
      float stamenOpen = mix(smootherstep(0.56, 0.84, uPhaseProgress), 1.0, reduced);
      vec3 curLocal = vec3(
        lilyLocal.x * mix(0.25, 1.0, stamenOpen),
        lilyLocal.y * mix(0.62, 1.0, stamenOpen),
        lilyLocal.z * mix(0.25, 1.0, stamenOpen)
      );
      bloomedTarget = LILY_HEAD_CENTER + vec3(
        curLocal.x,
        curLocal.y * LILY_COS_TILT - curLocal.z * LILY_SIN_TILT,
        curLocal.y * LILY_SIN_TILT + curLocal.z * LILY_COS_TILT
      );
      openWave = sin(stamenOpen * PI) * motionScale;
    }
  } else if (isSunflowerMode) {
    // Sunflower ray petals generate directly outward from the seed disc sides (no bud folding).
    openWave = sin(arrival * PI) * isPetal * motionScale;
  } else if (isBouquetMode) {
    // Bouquet: each individual flower blooms according to its own botanical species!
    if (bSubFold && isPetal > 0.5) {
      // Mini-roses fold into tight rosebuds along their own stem axis, then peel open layer by layer.
      float outerFirst = 1.0 - petalLayer;
      float localAng = atan(bLoc.z, bLoc.x);
      float angRipple = 0.5 + 0.5 * sin(localAng * 3.0 + petalLayer * 4.2);

      float openStart = 0.52 + outerFirst * 0.12 + angRipple * 0.03;
      float openEnd = min(0.88, openStart + 0.21);
      float openEase = mix(smootherstep(openStart, openEnd, uPhaseProgress), 1.0, reduced);
      float closedAmt = (1.0 - openEase) * motionScale;

      float rNorm = clamp(bHorizR / 1.02, 0.0, 1.0);
      float bendProfile = 0.34 + 0.66 * pow(rNorm, 1.1);
      float foldAngle = closedAmt * (1.16 + 0.28 * petalLayer) * bendProfile;
      vec3 localAxis = vec3(-bRadXZ.y, 0.0, bRadXZ.x);
      float halfFold = foldAngle * 0.5;
      vec4 localFoldQuat = vec4(localAxis * sin(halfFold), cos(halfFold));
      vec3 worldAxis = normalize(bRight * localAxis.x + bFwd * localAxis.z);
      foldQuat = vec4(worldAxis * sin(halfFold), cos(halfFold));

      vec3 bentLoc = rotateByQuat(bLoc, localFoldQuat);
      float tipPinch = mix(1.0, mix(0.28, 0.50, 1.0 - rNorm), closedAmt);
      float budLift = closedAmt * (0.22 * rNorm + 0.08 * petalLayer);
      openWave = sin(openEase * PI) * motionScale;
      float twistAngle = openWave * 0.14 * (0.4 + 0.6 * rNorm);
      float cosT = cos(twistAngle);
      float sinT = sin(twistAngle);
      vec2 twistedXZ = vec2(
        bentLoc.x * cosT - bentLoc.z * sinT,
        bentLoc.x * sinT + bentLoc.z * cosT
      ) * tipPinch;
      bloomedTarget = bPivot + (
        bRight * twistedXZ.x +
        bAxis * (bentLoc.y + budLift) +
        bFwd * twistedXZ.y
      ) * bScale;
    } else if (bSubEnclosed && isPetal > 0.5) {
      // Crown mini-lily forms a sealed pointed white bud along its axis, then peels open.
      float sArc = length(vec3(bLoc.x, max(bLoc.y, 0.0), bLoc.z));
      float sNorm = clamp((sArc - 0.065) / 0.92, 0.0, 1.0);

      float openStart = 0.52 + (1.0 - petalLayer) * 0.09 + (1.0 - sNorm) * 0.05;
      float openEnd = min(0.87, openStart + 0.21);
      float openEase = mix(smootherstep(openStart, openEnd, uPhaseProgress), 1.0, reduced);
      float closedAmt = (1.0 - openEase) * motionScale;

      float budY = 0.03 + sNorm * 0.92;
      float budEnvelope = sin(pow(sNorm, 0.72) * PI);
      float budR = mix(0.06, 0.008, sNorm) + 0.175 * budEnvelope;

      float curR = mix(budR, bHorizR, openEase);
      float curY = mix(budY, bLoc.y, openEase) + sin(openEase * PI) * 0.10 * sNorm * motionScale;
      bloomedTarget = bPivot + (
        bRight * (bRadXZ.x * curR) +
        bAxis * curY +
        bFwd * (bRadXZ.y * curR)
      ) * bScale;

      float openTilt = atan(bHorizR, max(bLoc.y, 0.01));
      float budTilt = mix(0.28, -0.22, sNorm);
      float lilyFoldAngle = closedAmt * clamp(openTilt - budTilt, 0.0, 1.75);
      vec3 localAxis = vec3(-bRadXZ.y, 0.0, bRadXZ.x);
      vec3 worldAxis = normalize(bRight * localAxis.x + bFwd * localAxis.z);
      float halfFold = lilyFoldAngle * 0.5;
      foldQuat = vec4(worldAxis * sin(halfFold), cos(halfFold));

      budTipScale = mix(1.0, mix(1.0, 0.58, smoothstep(0.68, 1.0, sNorm)), closedAmt);
      openWave = sin(openEase * PI) * motionScale;
    } else if (bSubEnclosed && isCenter > 0.5) {
      // Mini-lily yellow stamens emerge only as its white bud opens.
      float stamenOpen = mix(smootherstep(0.56, 0.84, uPhaseProgress), 1.0, reduced);
      bloomedTarget = bPivot + (
        bRight * (bLoc.x * mix(0.25, 1.0, stamenOpen)) +
        bAxis * (bLoc.y * mix(0.62, 1.0, stamenOpen)) +
        bFwd * (bLoc.z * mix(0.25, 1.0, stamenOpen))
      ) * bScale;
      openWave = sin(stamenOpen * PI) * motionScale;
    } else if (bSubRadial) {
      // Mini-sunflowers radiate directly outward from their seed discs without bud folding.
      openWave = sin(arrival * PI) * isPetal * motionScale;
    }

    if (isButterfly > 0.5) {
      // Morpho butterfly: hinged wing flapping around body spine, hovering figure-8 drift, and gentle banking.
      vec3 bfSpine = -bFwd;
      vec3 bfRel = aTargetPos - bPivot;
      float bfLx = dot(bfRel, bRight);
      float bfLy = dot(bfRel, bfSpine);
      float bfSide = bfLx >= 0.0 ? 1.0 : -1.0;
      float wingMask = smoothstep(0.014, 0.055, abs(bfLx));

      float bfGlide = 0.72 + 0.28 * sin(uTime * 1.15);
      float bfLag = -bfLy * 0.55 - abs(bfLx) * 0.65;
      float bfPhase = uTime * 9.6 + bfLag;
      float bfRawWave = sin(bfPhase) + 0.18 * sin(bfPhase * 2.0 - 0.45);
      float bfFlap = bfRawWave * 0.62 * bfGlide * wingMask * motionScale;

      float wingHalf = (-bfSide * bfFlap) * 0.5;
      vec4 wingQuat = vec4(bfSpine * sin(wingHalf), cos(wingHalf));

      float driftPhase = uTime * 0.68;
      float liftWave = sin(uTime * 9.6) * bfGlide;
      vec3 hoverOffset = vec3(
        sin(driftPhase) * 0.16 + sin(driftPhase * 2.0) * 0.045,
        sin(uTime * 0.96 + 0.5) * 0.11 - liftWave * 0.045,
        cos(driftPhase) * 0.13 + sin(uTime * 0.48) * 0.04
      ) * motionScale;

      float bankAngle = (cos(driftPhase) * 0.18 + sin(uTime * 1.35) * 0.05) * motionScale;
      float pitchAngle = (cos(uTime * 0.96 + 0.5) * 0.12 - liftWave * 0.06) * motionScale;
      vec4 bankQuat = vec4(bfSpine * sin(bankAngle * 0.5), cos(bankAngle * 0.5));
      vec4 pitchQuat = vec4(bRight * sin(pitchAngle * 0.5), cos(pitchAngle * 0.5));
      vec4 bodyTiltQuat = quatMul(pitchQuat, bankQuat);

      vec3 flappedRel = rotateByQuat(bfRel, wingQuat);
      vec3 tiltedRel = rotateByQuat(flappedRel, bodyTiltQuat);
      bloomedTarget = bPivot + tiltedRel + hoverOffset;
      foldQuat = quatMul(bodyTiltQuat, wingQuat);

      // Subtle iridescent wing shimmer synchronized with each beat.
      openWave = clamp(0.5 + 0.5 * sin(bfPhase), 0.0, 1.0) * wingMask * motionScale * 0.85;
    }
  } else {
    // Rose & Tulip: non-rigid organic 3D teardrop bud folding and outer-to-inner peel bloom.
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

    float bendProfile = 0.32 + 0.68 * pow(rNorm, 1.15);
    float foldAngle = closedAmt * (1.08 + 0.28 * petalLayer) * bendProfile;
    vec3 foldAxis = vec3(-outXZ.y, 0.0, outXZ.x);
    float halfFold = foldAngle * 0.5;
    foldQuat = vec4(foldAxis * sin(halfFold), cos(halfFold));

    vec3 bentRel = rotateByQuat(rel, foldQuat);
    float tipPinch = mix(1.0, mix(0.30, 0.52, 1.0 - rNorm), closedAmt);
    float budLift = closedAmt * (0.24 * rNorm + 0.10 * petalLayer);
    openWave = sin(openEase * PI) * isPetal * motionScale;
    float twistAngle = openWave * 0.12 * (0.4 + 0.6 * rNorm);
    float cosT = cos(twistAngle);
    float sinT = sin(twistAngle);
    vec2 twistedXZ = vec2(
      bentRel.x * cosT - bentRel.z * sinT,
      bentRel.x * sinT + bentRel.z * cosT
    ) * tipPinch;
    bloomedTarget = bloomPivot + vec3(twistedXZ.x, bentRel.y + budLift, twistedXZ.y);
  }

  // Gentle local weave-in near the growing tip so words appear organically without noisy cloud clutter.
  vec3 tuckedOrigin = vec3(bloomedTarget.x * 0.35, bloomedTarget.y - 0.22, bloomedTarget.z * 0.35);
  if (isSunflowerMode && isPetal > 0.5) {
    // Slide each sunflower ray petal word directly outward from the rim of the seed disc.
    tuckedOrigin = bloomedTarget - sfRadialDir * 0.20;
  } else if (isBouquetMode && bSubRadial && isPetal > 0.5) {
    tuckedOrigin = bloomedTarget - bWorldRadDir * (0.16 * bScale);
  } else if (isBouquetMode && (isPetal > 0.5 || isCenter > 0.5)) {
    tuckedOrigin = mix(bPivot, bloomedTarget, 0.55) - bAxis * (0.12 * bScale);
  } else if (partType > 4.5) {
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
  ) * (swayWeight * eased * motionScale * (1.0 - isButterfly));

  float qLenSq = dot(aOrient, aOrient);
  vec4 safeQuat = qLenSq > 1e-6 ? aOrient * inversesqrt(qLenSq) : vec4(0.0, 0.0, 0.0, 1.0);

  float instanceScale = max(0.01, aMeta.w);
  float arriveScale = mix(0.28, 1.0, eased) * budTipScale;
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
  bloomMode: BloomMode = 0,
): THREE.ShaderMaterial {
  const safeQuadScale =
    Number.isFinite(quadScale) && quadScale > 0 ? quadScale : 1.0;

  const uniforms: BotanicalShaderUniforms & Record<string, THREE.IUniform<unknown>> = {
    uTime: { value: 0 },
    uPhaseProgress: { value: reducedMotion ? 1 : 0 },
    uReducedMotion: { value: reducedMotion ? 1 : 0 },
    uQuadScale: { value: safeQuadScale },
    uBloomMode: { value: bloomMode },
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
