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
import { generateMultiBloomPoints } from './multi-bloom';
import type {
  BloomCount,
  FlowerDefinition,
  FlowerPalette,
  WordInstanceSpec,
} from './types';

// Slight forward pitch (~21 deg) opens the trumpet throat and stamens toward the viewer.
const HEAD_CENTER: Vec3 = [0, 0.72, 0.05];
const TILT_RAD = 0.36;
const COS_TILT = Math.cos(TILT_RAD);
const SIN_TILT = Math.sin(TILT_RAD);

function toWorldHead(lx: number, ly: number, lz: number): Vec3 {
  return [
    HEAD_CENTER[0] + lx,
    HEAD_CENTER[1] + ly * COS_TILT - lz * SIN_TILT,
    HEAD_CENTER[2] + ly * SIN_TILT + lz * COS_TILT,
  ];
}

function stemCurve(t: number): Vec3 {
  return [
    0.05 * Math.sin(t * Math.PI * 1.4) * (1 - 0.5 * t),
    mix(-2.42, 0.72, t),
    mix(0, 0.05, t) - 0.08 * Math.sin(t * Math.PI),
  ];
}

function lilyTepalPoint(
  baseAngle: number,
  whorl: number,
  length: number,
  maxHalfW: number,
  u: number,
  v: number,
): Vec3 {
  const flare = whorl === 0 ? 0.94 : 1.06;
  const r = 0.075 + length * flare * Math.pow(v, 1.02);
  const recurve =
    (whorl === 0 ? 0.34 : 0.44) * Math.pow(smoothstep(0.52, 1.0, v), 1.8);
  const yLocal =
    0.02 + 0.72 * Math.sin(v * Math.PI * 0.58) - recurve + 0.03 * u * u * v;

  const widthProfile = Math.sin(Math.pow(clamp(v, 0.002, 0.998), 0.72) * Math.PI);
  const tipPinch = 1 - 0.25 * smoothstep(0.75, 1.0, v);
  const lateral = u * maxHalfW * widthProfile * tipPinch;
  const midribGroove = -0.028 * (1 - u * u) * Math.sin(v * Math.PI);
  const marginWave = 0.024 * u * u * Math.sin(v * Math.PI * 3.0);

  const cosA = Math.cos(baseAngle);
  const sinA = Math.sin(baseAngle);
  const sideX = -sinA;
  const sideZ = cosA;

  return toWorldHead(
    cosA * r + sideX * lateral,
    yLocal + midribGroove + marginWave,
    sinA * r + sideZ * lateral,
  );
}

function lilyLeafPoint(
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

  const reach = 0.04 + v * length;
  const yArch = 0.26 * Math.sin(v * Math.PI * 0.68) - 0.28 * v * v;
  const widthShape = Math.sin(Math.pow(clamp(v, 0.002, 0.998), 0.68) * Math.PI);
  const lateral = u * maxWidth * 0.5 * widthShape;
  const vFold = 0.034 * Math.abs(u) * Math.sin(v * Math.PI);

  return [
    anchor[0] + dirX * reach + sideX * lateral,
    anchor[1] + yArch + vFold,
    anchor[2] + dirZ * reach + sideZ * lateral,
  ];
}

function generateLilyPoints(
  budget: number,
  palette: FlowerPalette,
  bloomCount: BloomCount = 1,
): WordInstanceSpec[] {
  if (bloomCount === 3 || bloomCount === 5) {
    return generateMultiBloomPoints('lily', bloomCount, budget, palette);
  }
  if (!Number.isFinite(budget) || budget <= 0) {
    return [];
  }

  const targetBudget = Math.floor(budget);
  const [centerCount, petalCount, stemCount, leafCount] = allocateBudgets(
    targetBudget,
    [0.11, 0.6, 0.12, 0.17],
  );
  const rng = createRng(0x1117b10d);
  const instances: WordInstanceSpec[] = [];
  let tokenIdx = 0;

  // Central pistil flanked by 6 curving stamen filaments and glowing anther tips
  const pistilCount =
    centerCount <= 0 ? 0 : Math.max(1, Math.floor(centerCount * 0.2));
  const stamenTotal = Math.max(0, centerCount - pistilCount);

  for (let i = 0; i < pistilCount; i++) {
    const v = pistilCount === 1 ? 0.5 : i / (pistilCount - 1);
    const phi = i * GOLDEN_ANGLE;
    const r = mix(0.018, 0.046, smoothstep(0.8, 1.0, v));
    const yLocal = mix(0.05, 0.72, v);
    const pos = toWorldHead(Math.cos(phi) * r, yLocal, Math.sin(phi) * r);
    const normal = normalizeVec3([Math.cos(phi), 0.35, Math.sin(phi)]);
    const shade = mix(0.86, 1.08, v);

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: pos,
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(palette.stem, palette.center, clamp(0.35 + 0.65 * v, 0, 1), shade),
      bloomDelay: mix(0.0, 0.19, v),
      swayWeight: mix(0.28, 0.52, v),
      scale: mix(0.54, 0.72, v),
      tokenIndexHint: tokenIdx++,
    });
  }

  for (let i = 0; i < stamenTotal; i++) {
    const s = i % 6;
    const v = clamp(
      (Math.floor(i / 6) + 0.5) / Math.max(1, Math.ceil(stamenTotal / 6)),
      0.02,
      0.99,
    );
    const basePhi = s * (Math.PI / 3) + Math.PI / 6;
    const filamentR = mix(0.036, 0.29, Math.pow(v, 0.85));
    const isAnther = v > 0.8;
    const antherProgress = smoothstep(0.8, 1.0, v);
    const crossPhi = basePhi + Math.PI * 0.5;
    const antherSpan = isAnther ? (i % 2 === 0 ? 1 : -1) * 0.045 * antherProgress : 0;
    const lx = Math.cos(basePhi) * filamentR + Math.cos(crossPhi) * antherSpan;
    const lz = Math.sin(basePhi) * filamentR + Math.sin(crossPhi) * antherSpan;
    const ly = mix(0.06, 0.76, v) + (isAnther ? 0.02 * Math.sin(antherProgress * Math.PI) : 0);
    const normal = normalizeVec3([Math.cos(basePhi), 0.32, Math.sin(basePhi)]);
    const shade = isAnther ? mix(1.0, 1.12, antherProgress) : mix(0.82, 1.02, v);

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorldHead(lx, ly, lz),
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: isAnther
        ? mixRgb(palette.center, palette.petalOuter, 0.26 * antherProgress, shade)
        : mixRgb(palette.petalInner, palette.center, clamp(0.2 + 0.65 * v, 0, 1), shade),
      bloomDelay: mix(0.04, 0.22, v),
      swayWeight: mix(0.3, 0.58, v),
      scale: isAnther ? mix(0.68, 0.82, antherProgress) : mix(0.52, 0.64, v),
      tokenIndexHint: tokenIdx++,
    });
  }

  // Slender upright stem flaring gently at the base of the trumpet throat
  for (let i = 0; i < stemCount; i++) {
    const t = stemCount === 1 ? 0 : i / (stemCount - 1);
    const center = stemCurve(t);
    const phi = i * GOLDEN_ANGLE;
    const radius =
      mix(0.058, 0.044, t) + 0.08 * Math.pow(smoothstep(0.84, 1.0, t), 1.4);
    const nx = Math.cos(phi);
    const nz = Math.sin(phi);
    const normal = normalizeVec3([nx, t > 0.88 ? -0.22 : 0.05, nz]);
    const tangent: Vec3 = [-nz, 0.42, nx];
    const shade = mix(0.84, 1.06, 0.5 * t + 0.5 * rng());

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [center[0] + nx * radius, center[1], center[2] + nz * radius],
      orient: quatFromFrame(tangent, normal),
      part: 'stem',
      color: mixRgb(palette.stem, palette.leaf, 0.2 * t, shade),
      bloomDelay: mix(0.22, 0.41, t),
      swayWeight: i === 0 ? 0 : smoothstep(0.0, 1.0, t) * 0.34,
      scale: mix(0.56, 0.72, t),
      tokenIndexHint: tokenIdx++,
    });
  }

  // Four spiraling narrow lance leaves along the upright stem
  const leafConfigs = [
    { attachT: 0.18, azimuth: 0.4, length: 0.92, width: 0.24 },
    { attachT: 0.36, azimuth: 2.32, length: 0.88, width: 0.22 },
    { attachT: 0.53, azimuth: 4.18, length: 0.8, width: 0.2 },
    { attachT: 0.69, azimuth: 5.72, length: 0.7, width: 0.18 },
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
      aspect: 2.3,
      interiorRatio: 0.84,
      widthAtV: (v) => 0.32 + 0.82 * Math.sin(Math.pow(v, 0.68) * Math.PI),
      rng,
      emit: (u, v) => {
        const { pos, dU, dV } = surfaceTangents(
          (su, sv) =>
            lilyLeafPoint(cfg.attachT, cfg.azimuth, cfg.length, cfg.width, su, sv),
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
          color: mixRgb(palette.stem, palette.leaf, clamp(0.3 + 0.7 * v, 0, 1), shade),
          bloomDelay: mix(0.26, 0.46, v),
          swayWeight: mix(0.22, 0.84, v),
          scale: mix(0.62, 0.88, v),
          tokenIndexHint: tokenIdx++,
        });
      },
    });
  }

  // Six elongated recurved tepals arranged in two whorls offset by 60 degrees
  const totalTepals = 6;
  let remainingPetals = petalCount;

  for (let idx = 0; idx < totalTepals; idx++) {
    const whorl = idx < 3 ? 0 : 1;
    const localIdx = idx % 3;
    const baseAngle = whorl * (Math.PI / 3) + localIdx * ((Math.PI * 2) / 3);
    const tepalLen = whorl === 0 ? 1.18 : 1.24;
    const maxHalfW = whorl === 0 ? 0.25 : 0.27;

    const count =
      idx === totalTepals - 1
        ? Math.max(0, remainingPetals)
        : Math.min(
            remainingPetals,
            Math.max(0, Math.round(remainingPetals / (totalTepals - idx))),
          );
    if (count <= 0) {
      continue;
    }
    remainingPetals -= count;

    sampleSurfacePatch({
      count,
      aspect: 1.9,
      interiorRatio: 0.84,
      widthAtV: (v) => 0.34 + 0.88 * Math.sin(Math.pow(v, 0.72) * Math.PI),
      rng,
      emit: (u, v) => {
        const { pos, dU, dV } = surfaceTangents(
          (su, sv) => lilyTepalPoint(baseAngle, whorl, tepalLen, maxHalfW, su, sv),
          u,
          v,
        );
        let normal = normalizeVec3(cross(dU, dV));
        const outward: Vec3 = [pos[0] - HEAD_CENTER[0], 0.45, pos[2] - HEAD_CENTER[2]];
        if (
          normal[0] * outward[0] + normal[1] * outward[1] + normal[2] * outward[2] <
          0
        ) {
          normal = [-normal[0], -normal[1], -normal[2]];
        }
        const midribShade = mix(0.92, 1.0, smoothstep(0.0, 0.32, Math.abs(u)));
        const colorT = clamp(0.12 * whorl + 0.78 * v + 0.1 * Math.abs(u), 0, 1);
        const shade = mix(0.88, 1.08, 0.65 * v + 0.35 * rng()) * midribShade;

        instances.push({
          startPos: sampleCloudPos(rng),
          targetPos: pos,
          orient: quatFromFrame(dV, normal),
          part: 'petal',
          color: mixRgb(palette.petalInner, palette.petalOuter, colorT, shade),
          bloomDelay: whorl === 0 ? mix(0.42, 0.78, v) : mix(0.54, 0.96, v),
          swayWeight: mix(0.35, 1.0, Math.pow(v, 1.15)),
          scale: mix(0.66, 1.24, 0.25 * whorl + 0.75 * v),
          tokenIndexHint: tokenIdx++,
        });
      },
    });
  }

  return instances.slice(0, targetBudget);
}

export const lilyDefinition: FlowerDefinition = {
  id: 'lily',
  name: 'Lily',
  subtitle: 'Six recurved star tepals flaring around slender stamens',
  defaultTokens: {
    center: ['nectar', 'stamen', 'core'],
    petal: ['lily', 'grace', 'bloom', 'petal', 'light'],
    stem: ['stem', 'grow', 'grace'],
    leaf: ['leaf', 'green', 'blade'],
    wrap: ['paper'],
    butterfly: ['fly'],
  },
  codeLines: [
    'for (let whorl = 0; whorl < 2; whorl++) {',
    '  const offset = whorl * (PI / 3);',
    '  for (let i = 0; i < 3; i++) {',
    '    const angle = offset + i * ((PI * 2) / 3);',
    '    const r = 0.075 + len * flare * pow(v, 1.02);',
    '    const recurve = curl * pow(smoothstep(0.52, 1, v), 1.8);',
    '    const y = 0.02 + 0.72 * sin(v * PI * 0.58) - recurve;',
    '    const width = maxW * sin(pow(v, 0.72) * PI);',
    '    emitRecurvedTepal(angle, r, y, u * width);',
    '  }',
    '}',
    'emitStamenRing(6, 0.29, 0.06, 0.76);',
    'emitLanceLeaves(stemCurve, 4);',
  ],
  generatePoints: generateLilyPoints,
};
