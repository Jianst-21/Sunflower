import {
  GOLDEN_ANGLE,
  clamp,
  mix,
  normalizeVec3,
  quatFromUnitVectors,
  smoothstep,
  type Vec3,
} from '../core/math';
import {
  allocateBudgets,
  createRng,
  cross,
  mixRgb,
  quatFromFrame,
  sampleCloudPos,
  sampleSurfacePatch,
  surfaceTangents,
} from './geometry-helpers';
import type { FlowerDefinition, FlowerPalette, WordInstanceSpec } from './types';

// Head tilted ~32 degrees above horizontal so the seed dome faces front-3/4 cleanly.
const TILT_RAD = 0.56;
const SIN_TILT = Math.sin(TILT_RAD);
const COS_TILT = Math.cos(TILT_RAD);
const HEAD_CENTER: Vec3 = [0, 0.84, 0.08];
const FACE_NORMAL: Vec3 = [0, SIN_TILT, COS_TILT];
const HEAD_UP: Vec3 = [0, COS_TILT, -SIN_TILT];

function stemCurve(t: number): Vec3 {
  return [
    0.07 * Math.sin(t * Math.PI * 1.5) * (1 - t),
    mix(-2.42, 0.77, t),
    -0.14 * Math.sin(t * Math.PI) - 0.025 * t,
  ];
}

function sunflowerPetalPoint(
  theta: number,
  ring: number,
  petalLength: number,
  maxHalfW: number,
  u: number,
  v: number,
): Vec3 {
  const dirX = Math.cos(theta);
  const dirY = Math.sin(theta);
  const sideX = -dirY;
  const sideY = dirX;

  const baseRadius = ring === 0 ? 0.42 : 0.45;
  const r = baseRadius + v * petalLength;
  const widthProfile = Math.sin(Math.pow(clamp(v, 0.001, 0.999), 0.72) * Math.PI);
  const lateral = u * maxHalfW * widthProfile;

  const ringLift = ring === 0 ? 0.09 : 0.02;
  const arch =
    ringLift * Math.sin(v * Math.PI * 0.85) -
    (ring === 0 ? 0.14 : 0.22) * v * v +
    0.022 * u * u * Math.sin(v * Math.PI);

  const localX = dirX * r + sideX * lateral;
  const localY = dirY * r + sideY * lateral;
  const droopY = -(ring === 0 ? 0.05 : 0.1) * v * v;

  return [
    HEAD_CENTER[0] + localX,
    HEAD_CENTER[1] + localY * HEAD_UP[1] + arch * FACE_NORMAL[1] + droopY,
    HEAD_CENTER[2] + localY * HEAD_UP[2] + arch * FACE_NORMAL[2],
  ];
}

function sunflowerLeafPoint(
  attachT: number,
  azimuth: number,
  length: number,
  maxWidth: number,
  u: number,
  v: number,
): Vec3 {
  const anchor = stemCurve(attachT);
  const dirX = Math.cos(azimuth);
  const dirZ = Math.sin(azimuth);
  const sideX = -dirZ;
  const sideZ = dirX;

  const reach = 0.05 + v * length;
  const yArch = 0.22 * Math.sin(v * Math.PI * 0.72) - 0.18 * v * v;
  const widthShape =
    Math.sin(Math.pow(clamp(v, 0.002, 0.998), 0.62) * Math.PI) *
    (1 + 0.2 * (1 - v));
  const lateral = u * maxWidth * 0.5 * widthShape;
  const vFold = 0.045 * Math.abs(u) * Math.sin(v * Math.PI);

  return [
    anchor[0] + dirX * reach + sideX * lateral,
    anchor[1] + yArch + vFold,
    anchor[2] + dirZ * reach + sideZ * lateral,
  ];
}

function generateSunflowerPoints(
  budget: number,
  palette: FlowerPalette,
): WordInstanceSpec[] {
  if (!Number.isFinite(budget) || budget <= 0) {
    return [];
  }

  const targetBudget = Math.floor(budget);
  const [centerCount, petalCount, stemCount, leafCount] = allocateBudgets(
    targetBudget,
    [0.21, 0.6, 0.09, 0.1],
  );
  const rng = createRng(0x51a7f103);
  const instances: WordInstanceSpec[] = [];
  let tokenIdx = 0;

  // Center seed dome using golden-angle Fibonacci phyllotaxis
  const discRadius = 0.46;
  for (let i = 0; i < centerCount; i++) {
    const t = (i + 0.5) / centerCount;
    const r = discRadius * Math.sqrt(t);
    const theta = i * GOLDEN_ANGLE;
    const lx = r * Math.cos(theta);
    const ly = r * Math.sin(theta);
    const domeZ = 0.15 * (1 - t * t) + 0.012 * Math.cos(t * Math.PI * 5);

    const targetPos: Vec3 = [
      HEAD_CENTER[0] + lx,
      HEAD_CENTER[1] + ly * HEAD_UP[1] + domeZ * FACE_NORMAL[1],
      HEAD_CENTER[2] + ly * HEAD_UP[2] + domeZ * FACE_NORMAL[2],
    ];

    const slope = 0.42 * Math.sqrt(t);
    const radialWorld: Vec3 = [
      Math.cos(theta),
      Math.sin(theta) * HEAD_UP[1],
      Math.sin(theta) * HEAD_UP[2],
    ];
    const normal = normalizeVec3([
      FACE_NORMAL[0] + radialWorld[0] * slope,
      FACE_NORMAL[1] + radialWorld[1] * slope,
      FACE_NORMAL[2] + radialWorld[2] * slope,
    ]);

    const outerBlend = 0.36 * smoothstep(0.68, 1.0, t);
    const shade = mix(0.88, 1.08, rng());
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos,
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(palette.center, palette.petalInner, outerBlend, shade),
      bloomDelay: mix(0.0, 0.22, t),
      swayWeight: mix(0.34, 0.46, t),
      scale: mix(0.56, 0.72, t),
      tokenIndexHint: tokenIdx++,
    });
  }

  // Stem with flared calyx cupping behind the seed disc
  for (let i = 0; i < stemCount; i++) {
    const t = stemCount === 1 ? 0 : i / (stemCount - 1);
    const center = stemCurve(t);
    const phi = i * GOLDEN_ANGLE;
    const radius =
      mix(0.088, 0.066, t) + 0.16 * Math.pow(smoothstep(0.85, 1.0, t), 1.4);
    const nx = Math.cos(phi);
    const nz = Math.sin(phi);
    const normal = normalizeVec3([nx, t > 0.88 ? -0.35 : 0.06, nz]);
    const tangent: Vec3 = [-nz, 0.38, nx];
    const shade = mix(0.84, 1.06, 0.5 * t + 0.5 * rng());

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [center[0] + nx * radius, center[1], center[2] + nz * radius],
      orient: quatFromFrame(tangent, normal),
      part: 'stem',
      color: mixRgb(palette.stem, palette.leaf, 0.22 * t, shade),
      bloomDelay: mix(0.22, 0.42, t),
      swayWeight: i === 0 ? 0 : smoothstep(0.0, 1.0, t) * 0.36,
      scale: mix(0.58, 0.74, t),
      tokenIndexHint: tokenIdx++,
    });
  }

  // Three broad ovate leaves branching cleanly at alternating heights
  const leafConfigs = [
    { attachT: 0.3, azimuth: 0.15, length: 0.96, width: 0.46 },
    { attachT: 0.48, azimuth: Math.PI - 0.18, length: 0.92, width: 0.44 },
    { attachT: 0.64, azimuth: -Math.PI * 0.48, length: 0.82, width: 0.38 },
  ] as const;

  let remainingLeaves = leafCount;
  for (let li = 0; li < leafConfigs.length; li++) {
    const cfg = leafConfigs[li];
    const count =
      li === leafConfigs.length - 1
        ? Math.max(0, remainingLeaves)
        : Math.min(
            remainingLeaves,
            Math.floor(remainingLeaves / (leafConfigs.length - li)),
          );
    if (count <= 0) {
      continue;
    }
    remainingLeaves -= count;

    sampleSurfacePatch({
      count,
      aspect: 1.4,
      interiorRatio: 0.86,
      widthAtV: (v) => 0.45 + 0.85 * Math.sin(v * Math.PI),
      rng,
      emit: (u, v) => {
        const { pos, dU, dV } = surfaceTangents(
          (su, sv) =>
            sunflowerLeafPoint(cfg.attachT, cfg.azimuth, cfg.length, cfg.width, su, sv),
          u,
          v,
        );
        let normal = normalizeVec3(cross(dU, dV));
        if (normal[1] < 0) {
          normal = [-normal[0], -normal[1], -normal[2]];
        }
        const shade = mix(0.84, 1.08, 0.6 * v + 0.4 * Math.abs(u));
        instances.push({
          startPos: sampleCloudPos(rng),
          targetPos: pos,
          orient: quatFromFrame(dV, normal),
          part: 'leaf',
          color: mixRgb(palette.stem, palette.leaf, clamp(0.35 + 0.65 * v, 0, 1), shade),
          bloomDelay: mix(0.28, 0.46, v),
          swayWeight: mix(0.24, 0.86, v),
          scale: mix(0.66, 0.92, v),
          tokenIndexHint: tokenIdx++,
        });
      },
    });
  }

  // Two staggered rings of elongated ray petals (18 inner + 22 outer = 40 petals)
  const totalPetals = 40;
  const innerCount = 18;
  let remainingPetalPoints = petalCount;

  for (let pIdx = 0; pIdx < totalPetals; pIdx++) {
    const isOuter = pIdx >= innerCount;
    const ring = isOuter ? 1 : 0;
    const ringTotal = isOuter ? totalPetals - innerCount : innerCount;
    const idxInRing = isOuter ? pIdx - innerCount : pIdx;
    const baseAngle =
      (idxInRing / ringTotal) * Math.PI * 2 +
      (isOuter ? Math.PI / ringTotal : 0) +
      (rng() - 0.5) * 0.04;

    const petalLen = (isOuter ? 1.05 : 0.92) + (rng() - 0.5) * 0.08;
    const maxHalfW = isOuter ? 0.132 : 0.122;

    const count =
      pIdx === totalPetals - 1
        ? Math.max(0, remainingPetalPoints)
        : Math.min(
            remainingPetalPoints,
            Math.max(0, Math.round(remainingPetalPoints / (totalPetals - pIdx))),
          );
    if (count <= 0) {
      continue;
    }
    remainingPetalPoints -= count;

    sampleSurfacePatch({
      count,
      aspect: 2.2,
      interiorRatio: 0.84,
      widthAtV: (v) => 0.35 + 0.9 * Math.sin(Math.pow(v, 0.72) * Math.PI),
      rng,
      emit: (u, v) => {
        const { pos, dU, dV } = surfaceTangents(
          (su, sv) => sunflowerPetalPoint(baseAngle, ring, petalLen, maxHalfW, su, sv),
          u,
          v,
        );
        let normal = normalizeVec3(cross(dU, dV));
        const dotFace =
          normal[0] * FACE_NORMAL[0] +
          normal[1] * FACE_NORMAL[1] +
          normal[2] * FACE_NORMAL[2];
        if (dotFace < 0) {
          normal = [-normal[0], -normal[1], -normal[2]];
        }
        const colorMix = clamp(0.16 * ring + 0.78 * v + 0.08 * Math.abs(u), 0, 1);
        const shade = mix(0.92, 1.06, 0.7 * v + 0.3 * rng());
        instances.push({
          startPos: sampleCloudPos(rng),
          targetPos: pos,
          orient: quatFromFrame(dV, normal),
          part: 'petal',
          color: mixRgb(palette.petalInner, palette.petalOuter, colorMix, shade),
          bloomDelay: isOuter ? mix(0.56, 0.96, v) : mix(0.42, 0.76, v),
          swayWeight: mix(0.42, 1.0, Math.pow(v, 1.15)),
          scale: mix(0.68, 1.24, 0.3 * ring + 0.7 * v),
          tokenIndexHint: tokenIdx++,
        });
      },
    });
  }

  return instances.slice(0, targetBudget);
}

export const sunflowerDefinition: FlowerDefinition = {
  id: 'sunflower',
  name: 'Sunflower',
  subtitle: 'Golden-angle seed dome framed by layered ray petals',
  defaultTokens: {
    center: ['seed', 'core', 'golden'],
    petal: ['sunflower', 'sun', 'petal', 'radiance', 'bloom'],
    stem: ['stem', 'grow', 'root'],
    leaf: ['leaf', 'green', 'light'],
    wrap: ['paper'],
    butterfly: ['fly'],
  },
  codeLines: [
    'const tilt = 0.56; // 32 deg sunward pitch',
    'for (let i = 0; i < seedCount; i++) {',
    '  const t = (i + 0.5) / seedCount;',
    '  const r = 0.46 * Math.sqrt(t);',
    '  const theta = i * GOLDEN_ANGLE;',
    '  const domeZ = 0.15 * (1 - t * t);',
    '  emitSeed(r * cos(theta), r * sin(theta), domeZ);',
    '}',
    'for (let p = 0; p < 40; p++) {',
    '  const ring = p < 18 ? 0 : 1;',
    '  const arch = 0.09 * sin(v * PI) - 0.22 * v * v;',
    '  const width = maxW * sin(pow(v, 0.72) * PI);',
    '  emitRayPetal(ringAngle(p), width, arch);',
    '}',
  ],
  generatePoints: generateSunflowerPoints,
};
