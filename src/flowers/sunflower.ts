import {
  GOLDEN_ANGLE,
  clamp,
  mix,
  normalizeVec3,
  quatFromUnitVectors,
  smoothstep,
  type Quat,
  type Vec3,
} from '../core/math';
import type { FlowerDefinition, FlowerPalette, WordInstanceSpec } from './types';

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function quatFromFrame(tangentHint: Vec3, normalInput: Vec3): Quat {
  const n = normalizeVec3(normalInput);
  const dotTN =
    tangentHint[0] * n[0] + tangentHint[1] * n[1] + tangentHint[2] * n[2];
  const rawX: Vec3 = [
    tangentHint[0] - dotTN * n[0],
    tangentHint[1] - dotTN * n[1],
    tangentHint[2] - dotTN * n[2],
  ];
  if (Math.hypot(rawX[0], rawX[1], rawX[2]) < 1e-5) {
    return quatFromUnitVectors([0, 0, 1], n);
  }

  const eX = normalizeVec3(rawX);
  const eY = normalizeVec3(cross(n, eX));

  const m00 = eX[0];
  const m01 = eY[0];
  const m02 = n[0];
  const m10 = eX[1];
  const m11 = eY[1];
  const m12 = n[1];
  const m20 = eX[2];
  const m21 = eY[2];
  const m22 = n[2];

  const trace = m00 + m11 + m22;
  let x: number;
  let y: number;
  let z: number;
  let w: number;

  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    w = 0.25 / s;
    x = (m21 - m12) * s;
    y = (m02 - m20) * s;
    z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }

  const len = Math.hypot(x, y, z, w);
  if (!Number.isFinite(len) || len === 0) {
    return [0, 0, 0, 1];
  }
  return [x / len, y / len, z / len, w / len];
}

function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
  shade = 1,
): readonly [number, number, number] {
  return [
    clamp(mix(a[0], b[0], t) * shade, 0, 255),
    clamp(mix(a[1], b[1], t) * shade, 0, 255),
    clamp(mix(a[2], b[2], t) * shade, 0, 255),
  ];
}

function sampleCloudPos(rng: () => number): Vec3 {
  const angle = rng() * Math.PI * 2;
  const radius = mix(4.5, 9.5, Math.sqrt(rng()));
  const height = mix(-4.0, 5.0, rng());
  return [
    Math.cos(angle) * radius,
    height,
    Math.sin(angle) * radius * 0.88,
  ];
}

function allocateBudgets(
  budget: number,
  ratios: readonly [number, number, number, number],
): [number, number, number, number] {
  const c = Math.max(1, Math.floor(budget * ratios[0]));
  const s = Math.max(1, Math.floor(budget * ratios[2]));
  const l = Math.max(1, Math.floor(budget * ratios[3]));
  const p = Math.max(1, budget - c - s - l);
  return [c, p, s, l];
}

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
    const targetPos: Vec3 = [
      center[0] + nx * radius,
      center[1],
      center[2] + nz * radius,
    ];
    const normal = normalizeVec3([nx, t > 0.88 ? -0.35 : 0.06, nz]);
    const tangent: Vec3 = [-nz, 0.38, nx];
    const shade = mix(0.84, 1.06, 0.5 * t + 0.5 * rng());

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos,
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

  const eps = 0.015;
  for (let li = 0; li < leafConfigs.length; li++) {
    const cfg = leafConfigs[li];
    const count =
      li === leafConfigs.length - 1
        ? leafCount - Math.floor(leafCount / 3) * 2
        : Math.floor(leafCount / 3);
    const rows = Math.max(2, Math.round(Math.sqrt(count * 1.4)));
    const interiorTarget = Math.max(1, Math.floor(count * 0.86));
    let emitted = 0;

    const emitLeafPoint = (u: number, v: number): void => {
      const p = sunflowerLeafPoint(cfg.attachT, cfg.azimuth, cfg.length, cfg.width, u, v);
      const pU = sunflowerLeafPoint(
        cfg.attachT,
        cfg.azimuth,
        cfg.length,
        cfg.width,
        clamp(u + eps, -1, 1),
        v,
      );
      const pV = sunflowerLeafPoint(
        cfg.attachT,
        cfg.azimuth,
        cfg.length,
        cfg.width,
        u,
        clamp(v + eps, 0, 1),
      );
      const dU: Vec3 = [pU[0] - p[0], pU[1] - p[1], pU[2] - p[2]];
      const dV: Vec3 = [pV[0] - p[0], pV[1] - p[1], pV[2] - p[2]];
      let normal = normalizeVec3(cross(dU, dV));
      if (normal[1] < 0) {
        normal = [-normal[0], -normal[1], -normal[2]];
      }

      const shade = mix(0.84, 1.08, 0.6 * v + 0.4 * Math.abs(u));
      instances.push({
        startPos: sampleCloudPos(rng),
        targetPos: p,
        orient: quatFromFrame(dV, normal),
        part: 'leaf',
        color: mixRgb(palette.stem, palette.leaf, clamp(0.35 + 0.65 * v, 0, 1), shade),
        bloomDelay: mix(0.28, 0.46, v),
        swayWeight: mix(0.24, 0.86, v),
        scale: mix(0.66, 0.92, v),
        tokenIndexHint: tokenIdx++,
      });
      emitted++;
    };

    for (let r = 0; r < rows && emitted < interiorTarget; r++) {
      const vBase = (r + 0.5) / rows;
      const cols = Math.max(
        1,
        Math.round((interiorTarget / rows) * (0.45 + 0.85 * Math.sin(vBase * Math.PI))),
      );
      for (let c = 0; c < cols && emitted < interiorTarget; c++) {
        const v = clamp(vBase + (rng() - 0.5) * (0.5 / rows), 0.04, 0.98);
        const uBase = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
        const u = clamp(uBase * 0.88 + (rng() - 0.5) * 0.14, -0.96, 0.96);
        emitLeafPoint(u, v);
      }
    }

    const rimNeeded = count - emitted;
    for (let k = 0; k < rimNeeded; k++) {
      const side = k % 2 === 0 ? -1 : 1;
      const v = clamp(mix(0.12, 0.98, (k + 0.5) / Math.max(1, rimNeeded)), 0.06, 0.99);
      const u = side * mix(0.86, 0.97, rng());
      emitLeafPoint(u, v);
    }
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

    const rows = Math.max(3, Math.round(Math.sqrt(count * 2.2)));
    const interiorTarget = Math.max(1, Math.floor(count * 0.84));
    let emitted = 0;

    const emitPetalPoint = (u: number, v: number): void => {
      const pos = sunflowerPetalPoint(baseAngle, ring, petalLen, maxHalfW, u, v);
      const posU = sunflowerPetalPoint(
        baseAngle,
        ring,
        petalLen,
        maxHalfW,
        clamp(u + eps, -1, 1),
        v,
      );
      const posV = sunflowerPetalPoint(
        baseAngle,
        ring,
        petalLen,
        maxHalfW,
        u,
        clamp(v + eps, 0, 1),
      );
      const dU: Vec3 = [posU[0] - pos[0], posU[1] - pos[1], posU[2] - pos[2]];
      const dV: Vec3 = [posV[0] - pos[0], posV[1] - pos[1], posV[2] - pos[2]];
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
      emitted++;
    };

    for (let r = 0; r < rows && emitted < interiorTarget; r++) {
      const vBase = (r + 0.5) / rows;
      const wFactor = Math.sin(Math.pow(vBase, 0.72) * Math.PI);
      const cols = Math.max(
        1,
        Math.round((interiorTarget / rows) * (0.35 + 0.9 * wFactor)),
      );

      for (let c = 0; c < cols && emitted < interiorTarget; c++) {
        const v = clamp(vBase + (rng() - 0.5) * (0.45 / rows), 0.03, 0.99);
        const uBase = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
        const u = clamp(uBase * 0.86 + (rng() - 0.5) * 0.12, -0.95, 0.95);
        emitPetalPoint(u, v);
      }
    }

    const rimNeeded = count - emitted;
    for (let k = 0; k < rimNeeded; k++) {
      const side = k % 2 === 0 ? -1 : 1;
      const v = clamp(mix(0.1, 0.99, (k + 0.5) / Math.max(1, rimNeeded)), 0.05, 0.995);
      const u = side * mix(0.86, 0.97, rng());
      emitPetalPoint(u, v);
    }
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
