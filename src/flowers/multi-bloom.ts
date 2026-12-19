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
import type {
  FlowerPalette,
  InstanceBloomStyle,
  WordInstanceSpec,
} from './types';

export type MultiBloomSpecies = 'rose' | 'lily' | 'tulip';

interface BranchBloomBasis {
  origin: Vec3;
  right: Vec3;
  axis: Vec3;
  fwd: Vec3;
  scale: number;
}

interface BranchHeadSpec {
  origin: Vec3;
  aim: Vec3;
  scale: number;
  /** Main-stalk attachment height [0, 1]; undefined for the crown bloom at the tip. */
  forkT?: number;
  shadeOffset: number;
}

const TRIO_LAYOUT: readonly BranchHeadSpec[] = [
  {
    origin: [0.02, 1.18, 0.02],
    aim: [0.04, 0.95, 0.3],
    scale: 0.78,
    shadeOffset: 0.03,
  },
  {
    origin: [-0.66, 0.68, 0.26],
    aim: [-0.34, 0.86, 0.38],
    scale: 0.7,
    forkT: 0.78,
    shadeOffset: -0.02,
  },
  {
    origin: [0.64, 0.38, -0.18],
    aim: [0.36, 0.84, 0.4],
    scale: 0.68,
    forkT: 0.7,
    shadeOffset: -0.04,
  },
];

const FIVE_LAYOUT: readonly BranchHeadSpec[] = [
  {
    origin: [0.02, 1.3, 0.02],
    aim: [0.03, 0.94, 0.33],
    scale: 0.62,
    shadeOffset: 0.04,
  },
  {
    origin: [0.48, 0.94, 0.3],
    aim: [0.28, 0.86, 0.42],
    scale: 0.52,
    forkT: 0.87,
    shadeOffset: 0.01,
  },
  {
    origin: [-0.62, 0.82, 0.08],
    aim: [-0.34, 0.86, 0.37],
    scale: 0.58,
    forkT: 0.79,
    shadeOffset: -0.01,
  },
  {
    origin: [0.58, 0.42, -0.28],
    aim: [0.34, 0.86, 0.36],
    scale: 0.55,
    forkT: 0.72,
    shadeOffset: -0.03,
  },
  {
    origin: [-0.42, 0.18, 0.38],
    aim: [-0.24, 0.82, 0.52],
    scale: 0.53,
    forkT: 0.65,
    shadeOffset: -0.04,
  },
];

function makeBranchBasis(
  origin: Vec3,
  aim: Vec3,
  scale: number,
): BranchBloomBasis {
  const axis = normalizeVec3(aim);
  const refUp: Vec3 = Math.abs(axis[1]) > 0.92 ? [0, 0, -1] : [0, 1, 0];
  const right = normalizeVec3(cross(refUp, axis));
  const fwd = normalizeVec3(cross(right, axis));
  return { origin, right, axis, fwd, scale };
}

function toWorld(
  basis: BranchBloomBasis,
  rx: number,
  ay: number,
  fz: number,
): Vec3 {
  const s = basis.scale;
  return [
    basis.origin[0] +
      (rx * basis.right[0] + ay * basis.axis[0] + fz * basis.fwd[0]) * s,
    basis.origin[1] +
      (rx * basis.right[1] + ay * basis.axis[1] + fz * basis.fwd[1]) * s,
    basis.origin[2] +
      (rx * basis.right[2] + ay * basis.axis[2] + fz * basis.fwd[2]) * s,
  ];
}

function dirToWorld(
  basis: BranchBloomBasis,
  rx: number,
  ay: number,
  fz: number,
): Vec3 {
  return normalizeVec3([
    rx * basis.right[0] + ay * basis.axis[0] + fz * basis.fwd[0],
    rx * basis.right[1] + ay * basis.axis[1] + fz * basis.fwd[1],
    rx * basis.right[2] + ay * basis.axis[2] + fz * basis.fwd[2],
  ]);
}

function bloomKinematics(
  basis: BranchBloomBasis,
  bloomStyle: InstanceBloomStyle,
): Pick<WordInstanceSpec, 'bloomPivot' | 'bloomAxis' | 'bloomScale' | 'bloomStyle'> {
  return {
    bloomPivot: basis.origin,
    bloomAxis: basis.axis,
    bloomScale: basis.scale,
    bloomStyle,
  };
}

function mainStalkPoint(t: number, crownCalyx: Vec3): Vec3 {
  const swayX = 0.065 * Math.sin(t * Math.PI * 1.65) * (1 - 0.65 * t);
  const swayZ = -0.055 * Math.sin(t * Math.PI) * (1 - 0.5 * t);
  return [
    mix(0, crownCalyx[0], Math.pow(t, 1.15)) + swayX,
    mix(-2.42, crownCalyx[1], t),
    mix(0, crownCalyx[2], Math.pow(t, 1.1)) + swayZ,
  ];
}

function mainStalkTangent(t: number, crownCalyx: Vec3): Vec3 {
  const eps = 0.01;
  const a = mainStalkPoint(clamp(t - eps, 0, 1), crownCalyx);
  const b = mainStalkPoint(clamp(t + eps, 0, 1), crownCalyx);
  return normalizeVec3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
}

function cubicBezier(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const u = 1 - t;
  const u2 = u * u;
  const u3 = u2 * u;
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    u3 * p0[0] + 3 * u2 * t * p1[0] + 3 * u * t2 * p2[0] + t3 * p3[0],
    u3 * p0[1] + 3 * u2 * t * p1[1] + 3 * u * t2 * p2[1] + t3 * p3[1],
    u3 * p0[2] + 3 * u2 * t * p1[2] + 3 * u * t2 * p2[2] + t3 * p3[2],
  ];
}

function cubicBezierTangent(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  t: number,
): Vec3 {
  const u = 1 - t;
  return normalizeVec3([
    3 * u * u * (p1[0] - p0[0]) +
      6 * u * t * (p2[0] - p1[0]) +
      3 * t * t * (p3[0] - p2[0]),
    3 * u * u * (p1[1] - p0[1]) +
      6 * u * t * (p2[1] - p1[1]) +
      3 * t * t * (p3[1] - p2[1]),
    3 * u * u * (p1[2] - p0[2]) +
      6 * u * t * (p2[2] - p1[2]) +
      3 * t * t * (p3[2] - p2[2]),
  ]);
}

function emitRoseHead(
  instances: WordInstanceSpec[],
  basis: BranchBloomBasis,
  palette: FlowerPalette,
  centerCount: number,
  petalCount: number,
  shadeOffset: number,
  bloomCount: 3 | 5,
  rng: () => number,
  nextToken: () => number,
): void {
  const kin = bloomKinematics(basis, 'fold');
  const quadBoost = bloomCount === 5 ? 1.16 : 1.06;

  for (let i = 0; i < centerCount; i++) {
    const t = (i + 0.5) / centerCount;
    const phi = i * GOLDEN_ANGLE;
    const r = mix(0.03, 0.165, t);
    const ay = mix(0.04, 0.34, t) + 0.04 * Math.sin(t * Math.PI * 3);
    const normal = dirToWorld(basis, Math.cos(phi) * 0.55, 0.78, Math.sin(phi) * 0.55);
    const tangent = dirToWorld(basis, -Math.sin(phi), 0.2, Math.cos(phi));
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, r * Math.cos(phi), ay, r * Math.sin(phi)),
      orient: quatFromFrame(tangent, normal),
      part: 'center',
      color: mixRgb(
        palette.center,
        palette.petalInner,
        0.42 * t,
        mix(0.88, 1.08, t) + shadeOffset,
      ),
      bloomDelay: mix(0.01, 0.22, t),
      swayWeight: mix(0.28, 0.46, t),
      scale: mix(0.7, 0.92, t) * quadBoost,
      tokenIndexHint: nextToken(),
      ...kin,
    });
  }

  const totalPetals = bloomCount === 3 ? 24 : 20;
  let remaining = petalCount;
  for (let k = 0; k < totalPetals && remaining > 0; k++) {
    const p = k / (totalPetals - 1);
    const count =
      k === totalPetals - 1
        ? remaining
        : Math.min(
            remaining,
            Math.max(
              1,
              Math.round((remaining / (totalPetals - k)) * mix(0.82, 1.16, p)),
            ),
          );
    remaining -= count;
    const theta = k * GOLDEN_ANGLE;
    const lean = mix(0.16, 1.06, p);

    sampleSurfacePatch({
      count,
      aspect: 0.95,
      interiorRatio: 0.82,
      rimStyle: 'cup-lip',
      widthAtV: (v) => 0.45 + 0.75 * Math.sin(Math.pow(v, 0.6) * Math.PI * 0.9),
      rng,
      emit: (u, v) => {
        const phi =
          theta + u * mix(0.54, 0.74, p) * Math.sin(v * Math.PI * 0.85 + 0.2);
        const r =
          mix(0.11, 0.38, p) +
          v * mix(0.32, 0.56, p) * Math.sin(lean) +
          0.08 * Math.sin(v * Math.PI);
        const ay =
          mix(-0.02, -0.08, p) + v * mix(0.32, 0.52, p) * Math.cos(lean);
        const normal = dirToWorld(basis, Math.cos(phi), 0.36, Math.sin(phi));
        const tangent = dirToWorld(basis, -Math.sin(phi), 0.1, Math.cos(phi));
        instances.push({
          startPos: sampleCloudPos(rng),
          targetPos: toWorld(basis, r * Math.cos(phi), ay, r * Math.sin(phi)),
          orient: quatFromFrame(tangent, normal),
          part: 'petal',
          color: mixRgb(
            palette.petalInner,
            palette.petalOuter,
            clamp(0.6 * p + 0.4 * v, 0, 1),
            mix(0.88, 1.08, 0.5 * p + 0.5 * v) + shadeOffset,
          ),
          bloomDelay: mix(0.42, 0.95, 0.6 * p + 0.4 * v),
          swayWeight: mix(0.34, 0.95, 0.4 * p + 0.6 * v),
          scale: mix(0.76, 1.24, 0.5 * p + 0.5 * v) * quadBoost,
          tokenIndexHint: nextToken(),
          ...kin,
        });
      },
    });
  }
}

function emitLilyHead(
  instances: WordInstanceSpec[],
  basis: BranchBloomBasis,
  palette: FlowerPalette,
  centerCount: number,
  petalCount: number,
  shadeOffset: number,
  bloomCount: 3 | 5,
  rng: () => number,
  nextToken: () => number,
): void {
  const kin = bloomKinematics(basis, 'enclosed');
  const quadBoost = bloomCount === 5 ? 1.15 : 1.05;

  const pistilCount =
    centerCount <= 0 ? 0 : Math.max(1, Math.floor(centerCount * 0.22));
  const stamenCount = Math.max(0, centerCount - pistilCount);

  for (let i = 0; i < pistilCount; i++) {
    const v = pistilCount === 1 ? 0.5 : i / (pistilCount - 1);
    const phi = i * GOLDEN_ANGLE;
    const r = mix(0.016, 0.04, smoothstep(0.8, 1.0, v));
    const ay = mix(0.04, 0.58, v);
    const normal = dirToWorld(basis, Math.cos(phi), 0.35, Math.sin(phi));
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, Math.cos(phi) * r, ay, Math.sin(phi) * r),
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(
        palette.stem,
        palette.center,
        clamp(0.35 + 0.65 * v, 0, 1),
        mix(0.88, 1.08, v) + shadeOffset,
      ),
      bloomDelay: mix(0.01, 0.19, v),
      swayWeight: mix(0.28, 0.52, v),
      scale: mix(0.64, 0.84, v) * quadBoost,
      tokenIndexHint: nextToken(),
      ...kin,
    });
  }

  for (let i = 0; i < stamenCount; i++) {
    const s = i % 6;
    const v = clamp(
      (Math.floor(i / 6) + 0.5) / Math.max(1, Math.ceil(stamenCount / 6)),
      0.04,
      0.99,
    );
    const phi = s * (Math.PI / 3) + Math.PI / 6;
    const r = mix(0.032, 0.25, Math.pow(v, 0.85));
    const ay = mix(0.06, 0.6, v);
    const isAnther = v > 0.8;
    const normal = dirToWorld(basis, Math.cos(phi), 0.35, Math.sin(phi));
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, Math.cos(phi) * r, ay, Math.sin(phi) * r),
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: isAnther
        ? mixRgb(palette.center, palette.petalOuter, 0.26, 1.06 + shadeOffset)
        : mixRgb(
            palette.petalInner,
            palette.center,
            clamp(0.2 + 0.65 * v, 0, 1),
            mix(0.86, 1.06, v) + shadeOffset,
          ),
      bloomDelay: mix(0.04, 0.22, v),
      swayWeight: mix(0.3, 0.56, v),
      scale: (isAnther ? 0.88 : mix(0.66, 0.82, v)) * quadBoost,
      tokenIndexHint: nextToken(),
      ...kin,
    });
  }

  const totalTepals = 6;
  let remaining = petalCount;
  for (let idx = 0; idx < totalTepals && remaining > 0; idx++) {
    const whorl = idx < 3 ? 0 : 1;
    const count =
      idx === totalTepals - 1
        ? remaining
        : Math.min(
            remaining,
            Math.max(1, Math.round(remaining / (totalTepals - idx))),
          );
    remaining -= count;
    const baseAngle = whorl * (Math.PI / 3) + (idx % 3) * ((Math.PI * 2) / 3);
    const flare = whorl === 0 ? 0.94 : 1.05;

    sampleSurfacePatch({
      count,
      aspect: 1.85,
      interiorRatio: 0.84,
      widthAtV: (v) => 0.36 + 0.88 * Math.sin(Math.pow(v, 0.72) * Math.PI),
      rng,
      emit: (u, v) => {
        const widthShape = Math.sin(
          Math.pow(clamp(v, 0.01, 0.99), 0.72) * Math.PI,
        );
        const r = 0.07 + 0.88 * Math.pow(v, 1.02) * flare;
        const lat = u * 0.23 * widthShape;
        const ay =
          0.54 * Math.sin(v * Math.PI * 0.58) -
          0.28 * Math.pow(smoothstep(0.52, 1, v), 1.8);
        const rx = Math.cos(baseAngle) * r - Math.sin(baseAngle) * lat;
        const fz = Math.sin(baseAngle) * r + Math.cos(baseAngle) * lat;
        const normal = dirToWorld(
          basis,
          Math.cos(baseAngle) * 0.35,
          0.92,
          Math.sin(baseAngle) * 0.35,
        );
        const tangent = dirToWorld(
          basis,
          Math.cos(baseAngle),
          0.16,
          Math.sin(baseAngle),
        );
        instances.push({
          startPos: sampleCloudPos(rng),
          targetPos: toWorld(basis, rx, ay, fz),
          orient: quatFromFrame(tangent, normal),
          part: 'petal',
          color: mixRgb(
            palette.petalInner,
            palette.petalOuter,
            clamp(0.14 * whorl + 0.82 * v, 0, 1),
            mix(0.9, 1.08, v) + shadeOffset,
          ),
          bloomDelay: whorl === 0 ? mix(0.42, 0.76, v) : mix(0.54, 0.96, v),
          swayWeight: mix(0.36, 0.98, v),
          scale: mix(0.76, 1.24, v) * quadBoost,
          tokenIndexHint: nextToken(),
          ...kin,
        });
      },
    });
  }
}

function emitTulipHead(
  instances: WordInstanceSpec[],
  basis: BranchBloomBasis,
  palette: FlowerPalette,
  centerCount: number,
  petalCount: number,
  shadeOffset: number,
  bloomCount: 3 | 5,
  rng: () => number,
  nextToken: () => number,
): void {
  const kin = bloomKinematics(basis, 'fold');
  const quadBoost = bloomCount === 5 ? 1.15 : 1.05;

  const pistilCount =
    centerCount <= 0 ? 0 : Math.max(1, Math.floor(centerCount * 0.26));
  const stamenCount = Math.max(0, centerCount - pistilCount);

  for (let i = 0; i < pistilCount; i++) {
    const v = pistilCount === 1 ? 0.5 : i / (pistilCount - 1);
    const phi = i * GOLDEN_ANGLE;
    const r = mix(0.024, 0.048, smoothstep(0.7, 1.0, v));
    const ay = mix(0.06, 0.62, v);
    const normal = dirToWorld(basis, Math.cos(phi), 0.25, Math.sin(phi));
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, Math.cos(phi) * r, ay, Math.sin(phi) * r),
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(
        palette.stem,
        palette.center,
        clamp(0.35 + 0.65 * v, 0, 1),
        mix(0.86, 1.08, v) + shadeOffset,
      ),
      bloomDelay: mix(0.01, 0.2, v),
      swayWeight: mix(0.26, 0.44, v),
      scale: mix(0.64, 0.84, v) * quadBoost,
      tokenIndexHint: nextToken(),
      ...kin,
    });
  }

  for (let i = 0; i < stamenCount; i++) {
    const s = i % 6;
    const v = clamp(
      (Math.floor(i / 6) + 0.5) / Math.max(1, Math.ceil(stamenCount / 6)),
      0.03,
      0.99,
    );
    const phi = s * (Math.PI / 3) + Math.PI / 6;
    const r = mix(0.045, 0.145, Math.sin(v * Math.PI * 0.65));
    const ay = mix(0.08, 0.6, v);
    const normal = dirToWorld(basis, Math.cos(phi), 0.3, Math.sin(phi));
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: toWorld(basis, Math.cos(phi) * r, ay, Math.sin(phi) * r),
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(
        palette.center,
        palette.petalOuter,
        0.22 * smoothstep(0.72, 1.0, v),
        mix(0.84, 1.08, v) + shadeOffset,
      ),
      bloomDelay: mix(0.04, 0.22, v),
      swayWeight: mix(0.28, 0.48, v),
      scale: mix(0.64, 0.84, v) * quadBoost,
      tokenIndexHint: nextToken(),
      ...kin,
    });
  }

  const totalTepals = 6;
  let remaining = petalCount;
  for (let idx = 0; idx < totalTepals && remaining > 0; idx++) {
    const whorl = idx < 3 ? 0 : 1;
    const count =
      idx === totalTepals - 1
        ? remaining
        : Math.min(
            remaining,
            Math.max(1, Math.round(remaining / (totalTepals - idx))),
          );
    remaining -= count;
    const baseAngle = whorl * (Math.PI / 3) + (idx % 3) * ((Math.PI * 2) / 3);
    const rBase = whorl === 0 ? 0.11 : 0.145;
    const rBelly = whorl === 0 ? 0.47 : 0.55;
    const rTip = whorl === 0 ? 0.31 : 0.39;
    const yBase = whorl === 0 ? 0.02 : 0.0;
    const yTop = whorl === 0 ? 1.02 : 1.04;
    const halfArc = whorl === 0 ? 0.86 : 0.9;

    sampleSurfacePatch({
      count,
      aspect: 1.15,
      interiorRatio: 0.84,
      rimStyle: 'cup-lip',
      widthAtV: (v) => 0.42 + 0.78 * Math.sin(Math.pow(v, 0.55) * Math.PI * 0.94),
      rng,
      emit: (u, v) => {
        const rMid = mix(rBase, rBelly, smoothstep(0.0, 0.48, v));
        const r =
          mix(rMid, rTip, smoothstep(0.48, 1.0, v)) +
          0.022 * Math.sin(v * Math.PI) +
          0.055 * (1 - u * u) * Math.sin(v * Math.PI);
        const span =
          halfArc *
          Math.sin(Math.pow(clamp(v, 0.004, 0.996), 0.55) * Math.PI * 0.94 + 0.14);
        const phi = baseAngle + u * span;
        const ay =
          mix(yBase, yTop, Math.pow(v, 0.92)) -
          0.045 * u * u * smoothstep(0.5, 1.0, v);
        const normal = dirToWorld(basis, Math.cos(phi), 0.16, Math.sin(phi));
        const tangent = dirToWorld(basis, -Math.sin(phi), 0.06, Math.cos(phi));
        instances.push({
          startPos: sampleCloudPos(rng),
          targetPos: toWorld(basis, r * Math.cos(phi), ay, r * Math.sin(phi)),
          orient: quatFromFrame(tangent, normal),
          part: 'petal',
          color: mixRgb(
            palette.petalInner,
            palette.petalOuter,
            clamp(0.14 * whorl + 0.78 * v + 0.1 * Math.abs(u), 0, 1),
            mix(0.88, 1.07, 0.65 * v + 0.2 * whorl + 0.15 * rng()) + shadeOffset,
          ),
          bloomDelay: whorl === 0 ? mix(0.42, 0.78, v) : mix(0.55, 0.96, v),
          swayWeight: mix(0.32, 0.98, Math.pow(v, 1.15)),
          scale: mix(0.76, 1.26, 0.22 * whorl + 0.78 * v) * quadBoost,
          tokenIndexHint: nextToken(),
          ...kin,
        });
      },
    });
  }
}

function emitBranchingStem(
  instances: WordInstanceSpec[],
  heads: readonly BranchHeadSpec[],
  crownCalyx: Vec3,
  stemCount: number,
  species: MultiBloomSpecies,
  palette: FlowerPalette,
  rng: () => number,
  nextToken: () => number,
): void {
  if (stemCount <= 0) {
    return;
  }

  const sideBranches = heads.filter((head) => head.forkT !== undefined);
  const mainRatio = sideBranches.length >= 4 ? 0.5 : 0.58;
  const mainCount = Math.max(1, Math.round(stemCount * mainRatio));
  let remainingSide = Math.max(0, stemCount - mainCount);

  // Main upright branching stalk
  for (let i = 0; i < mainCount; i++) {
    const t = mainCount === 1 ? 0 : i / (mainCount - 1);
    const center = mainStalkPoint(t, crownCalyx);
    const dir = mainStalkTangent(t, crownCalyx);
    const phi = i * GOLDEN_ANGLE;
    const baseRad = species === 'tulip' ? 0.068 : 0.06;
    const radius =
      mix(baseRad, 0.04, t) + 0.075 * Math.pow(smoothstep(0.86, 1.0, t), 1.4);
    const nx = Math.cos(phi);
    const nz = Math.sin(phi);
    const normal = normalizeVec3([nx, t > 0.88 ? -0.22 : 0.06, nz]);
    const tangent = normalizeVec3([
      dir[0] * 0.6 - nz * 0.4,
      dir[1] * 0.82,
      dir[2] * 0.6 + nx * 0.4,
    ]);
    const shade = mix(0.84, 1.06, 0.5 * t + 0.5 * rng());

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [center[0] + nx * radius, center[1], center[2] + nz * radius],
      orient: quatFromFrame(tangent, normal),
      part: 'stem',
      color: mixRgb(palette.stem, palette.leaf, 0.22 * t, shade),
      bloomDelay: mix(0.22, 0.42, t),
      swayWeight: i === 0 ? 0 : smoothstep(0.0, 1.0, t) * 0.32,
      scale: mix(0.68, 0.88, t),
      tokenIndexHint: nextToken(),
    });
  }

  // Graceful curved side pedicels forking from the main stalk up into each side bloom calyx
  for (let bi = 0; bi < sideBranches.length && remainingSide > 0; bi++) {
    const head = sideBranches[bi];
    const count =
      bi === sideBranches.length - 1
        ? remainingSide
        : Math.min(
            remainingSide,
            Math.max(1, Math.round(remainingSide / (sideBranches.length - bi))),
          );
    remainingSide -= count;

    const forkT = head.forkT ?? 0.55;
    const forkPt = mainStalkPoint(forkT, crownCalyx);
    const forkDir = mainStalkTangent(forkT, crownCalyx);
    const aimNorm = normalizeVec3(head.aim);
    const calyxAnchor: Vec3 = [
      head.origin[0] - aimNorm[0] * 0.07 * head.scale,
      head.origin[1] - aimNorm[1] * 0.07 * head.scale,
      head.origin[2] - aimNorm[2] * 0.07 * head.scale,
    ];

    const outVec = normalizeVec3([
      calyxAnchor[0] - forkPt[0],
      0.32,
      calyxAnchor[2] - forkPt[2],
    ]);
    const p1: Vec3 = [
      forkPt[0] + forkDir[0] * 0.18 + outVec[0] * 0.1,
      forkPt[1] + forkDir[1] * 0.22,
      forkPt[2] + forkDir[2] * 0.18 + outVec[2] * 0.1,
    ];
    const p2: Vec3 = [
      calyxAnchor[0] - aimNorm[0] * 0.18,
      calyxAnchor[1] - aimNorm[1] * 0.18,
      calyxAnchor[2] - aimNorm[2] * 0.18,
    ];

    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const pt = cubicBezier(forkPt, p1, p2, calyxAnchor, t);
      const dir = cubicBezierTangent(forkPt, p1, p2, calyxAnchor, t);
      const ref: Vec3 = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const uVec = normalizeVec3(cross(ref, dir));
      const vVec = normalizeVec3(cross(dir, uVec));
      const phi = (bi * 17 + i) * GOLDEN_ANGLE;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      const radialDir: Vec3 = [
        uVec[0] * cosP + vVec[0] * sinP,
        uVec[1] * cosP + vVec[1] * sinP,
        uVec[2] * cosP + vVec[2] * sinP,
      ];
      const radius =
        mix(0.028, 0.02, t) + 0.038 * Math.pow(smoothstep(0.84, 1.0, t), 1.5);
      const tangent = normalizeVec3([
        dir[0] * 0.72 - vVec[0] * cosP * 0.28,
        dir[1] * 0.72 - vVec[1] * cosP * 0.28,
        dir[2] * 0.72 - vVec[2] * cosP * 0.28,
      ]);
      const shade = mix(0.84, 1.06, 0.5 * t + 0.5 * rng());

      instances.push({
        startPos: sampleCloudPos(rng),
        targetPos: [
          pt[0] + radialDir[0] * radius,
          pt[1] + radialDir[1] * radius,
          pt[2] + radialDir[2] * radius,
        ],
        orient: quatFromFrame(tangent, radialDir),
        part: 'stem',
        color: mixRgb(palette.stem, palette.leaf, 0.26 * t, shade),
        bloomDelay: mix(0.28, 0.44, t),
        swayWeight: smoothstep(0.0, 1.0, forkT + (1 - forkT) * t) * 0.38,
        scale: mix(0.56, 0.74, t),
        tokenIndexHint: nextToken(),
      });
    }
  }
}

function emitBranchingLeaves(
  instances: WordInstanceSpec[],
  crownCalyx: Vec3,
  leafCount: number,
  species: MultiBloomSpecies,
  palette: FlowerPalette,
  rng: () => number,
  nextToken: () => number,
): void {
  if (leafCount <= 0) {
    return;
  }

  const leafConfigs =
    species === 'tulip'
      ? ([
          { attachT: 0.08, azimuth: 0.28, length: 1.18, width: 0.34, rise: 0.88 },
          { attachT: 0.16, azimuth: Math.PI + 0.48, length: 1.12, width: 0.32, rise: 0.82 },
          { attachT: 0.34, azimuth: -Math.PI * 0.46, length: 0.84, width: 0.24, rise: 0.42 },
          { attachT: 0.48, azimuth: Math.PI * 0.52, length: 0.72, width: 0.2, rise: 0.34 },
        ] as const)
      : species === 'lily'
        ? ([
            { attachT: 0.16, azimuth: 0.36, length: 0.94, width: 0.24, rise: 0.28 },
            { attachT: 0.3, azimuth: 2.24, length: 0.9, width: 0.22, rise: 0.26 },
            { attachT: 0.42, azimuth: 4.1, length: 0.82, width: 0.2, rise: 0.24 },
            { attachT: 0.56, azimuth: 5.58, length: 0.72, width: 0.18, rise: 0.22 },
          ] as const)
        : ([
            { attachT: 0.22, azimuth: 0.22, length: 0.86, width: 0.4, rise: 0.24 },
            { attachT: 0.36, azimuth: Math.PI - 0.28, length: 0.82, width: 0.38, rise: 0.22 },
            { attachT: 0.48, azimuth: -Math.PI * 0.52, length: 0.74, width: 0.34, rise: 0.2 },
            { attachT: 0.6, azimuth: Math.PI * 0.46, length: 0.66, width: 0.3, rise: 0.18 },
          ] as const);

  let remaining = leafCount;
  for (let li = 0; li < leafConfigs.length && remaining > 0; li++) {
    const cfg = leafConfigs[li];
    const count =
      li === leafConfigs.length - 1
        ? remaining
        : Math.min(
            remaining,
            Math.max(1, Math.floor(remaining / (leafConfigs.length - li))),
          );
    remaining -= count;

    const anchor = mainStalkPoint(cfg.attachT, crownCalyx);
    const dirX = Math.cos(cfg.azimuth);
    const dirZ = Math.sin(cfg.azimuth);
    const sideX = -dirZ;
    const sideZ = dirX;

    const leafPoint = (u: number, v: number): Vec3 => {
      const reach = 0.04 + v * cfg.length;
      const yArch = cfg.rise * Math.sin(v * Math.PI * 0.68) - 0.22 * v * v;
      const serration =
        species === 'rose'
          ? 1 + 0.08 * Math.sin(v * Math.PI * 9) * Math.sin(v * Math.PI)
          : 1;
      const widthShape =
        Math.sin(Math.pow(clamp(v, 0.002, 0.998), 0.66) * Math.PI) * serration;
      const lateral = u * cfg.width * 0.5 * widthShape;
      const vFold = 0.036 * Math.abs(u) * Math.sin(v * Math.PI);
      return [
        anchor[0] + dirX * reach + sideX * lateral,
        anchor[1] + yArch + vFold,
        anchor[2] + dirZ * reach + sideZ * lateral,
      ];
    };

    sampleSurfacePatch({
      count,
      aspect: species === 'rose' ? 1.45 : 2.15,
      interiorRatio: 0.85,
      widthAtV: (v) => 0.38 + 0.84 * Math.sin(Math.pow(v, 0.68) * Math.PI),
      rng,
      emit: (u, v) => {
        const { pos, dU, dV } = surfaceTangents(leafPoint, u, v);
        let normal = normalizeVec3(cross(dU, dV));
        if (normal[1] < 0) {
          normal = [-normal[0], -normal[1], -normal[2]];
        }
        const shade = mix(0.84, 1.08, 0.58 * v + 0.42 * Math.abs(u));
        instances.push({
          startPos: sampleCloudPos(rng),
          targetPos: pos,
          orient: quatFromFrame(dV, normal),
          part: 'leaf',
          color: mixRgb(
            palette.stem,
            palette.leaf,
            clamp(0.32 + 0.68 * v, 0, 1),
            shade,
          ),
          bloomDelay: mix(0.26, 0.46, v),
          swayWeight: mix(0.22, 0.82, v),
          scale: mix(0.7, 0.96, v),
          tokenIndexHint: nextToken(),
        });
      },
    });
  }
}

export function generateMultiBloomPoints(
  species: MultiBloomSpecies,
  bloomCount: 3 | 5,
  budget: number,
  palette: FlowerPalette,
): WordInstanceSpec[] {
  if (!Number.isFinite(budget) || budget <= 0) {
    return [];
  }

  const targetBudget = Math.floor(budget);
  const [centerBudget, petalBudget, stemBudget, leafBudget] = allocateBudgets(
    targetBudget,
    species === 'rose'
      ? [0.12, 0.6, 0.16, 0.12]
      : [0.11, 0.59, 0.16, 0.14],
  );

  const seedBase =
    species === 'rose' ? 0x205e35a1 : species === 'lily' ? 0x111735b2 : 0x71c135c3;
  const rng = createRng(seedBase ^ (bloomCount * 0x9e3779b1));
  const instances: WordInstanceSpec[] = [];
  let tokenIdx = 0;
  const nextToken = (): number => tokenIdx++;

  const heads = bloomCount === 3 ? TRIO_LAYOUT : FIVE_LAYOUT;
  const crown = heads[0];
  const crownAxis = normalizeVec3(crown.aim);
  const crownCalyx: Vec3 = [
    crown.origin[0] - crownAxis[0] * 0.08 * crown.scale,
    crown.origin[1] - crownAxis[1] * 0.08 * crown.scale,
    crown.origin[2] - crownAxis[2] * 0.08 * crown.scale,
  ];

  // Weight per-head instance distribution slightly toward larger blooms so density stays even
  const weightSum = heads.reduce((sum, h) => sum + h.scale * h.scale, 0);
  let remCenter = centerBudget;
  let remPetal = petalBudget;

  for (let i = 0; i < heads.length; i++) {
    const head = heads[i];
    const ratio = (head.scale * head.scale) / weightSum;
    const cCount =
      i === heads.length - 1
        ? remCenter
        : Math.min(remCenter, Math.max(1, Math.round(centerBudget * ratio)));
    const pCount =
      i === heads.length - 1
        ? remPetal
        : Math.min(remPetal, Math.max(1, Math.round(petalBudget * ratio)));
    remCenter -= cCount;
    remPetal -= pCount;

    const basis = makeBranchBasis(head.origin, head.aim, head.scale);
    if (species === 'rose') {
      emitRoseHead(
        instances,
        basis,
        palette,
        cCount,
        pCount,
        head.shadeOffset,
        bloomCount,
        rng,
        nextToken,
      );
    } else if (species === 'lily') {
      emitLilyHead(
        instances,
        basis,
        palette,
        cCount,
        pCount,
        head.shadeOffset,
        bloomCount,
        rng,
        nextToken,
      );
    } else {
      emitTulipHead(
        instances,
        basis,
        palette,
        cCount,
        pCount,
        head.shadeOffset,
        bloomCount,
        rng,
        nextToken,
      );
    }
  }

  emitBranchingStem(
    instances,
    heads,
    crownCalyx,
    stemBudget,
    species,
    palette,
    rng,
    nextToken,
  );
  emitBranchingLeaves(
    instances,
    crownCalyx,
    leafBudget,
    species,
    palette,
    rng,
    nextToken,
  );

  return instances.slice(0, targetBudget);
}
