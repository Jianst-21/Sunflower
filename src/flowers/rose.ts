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

const HEAD_CENTER: Vec3 = [0, 0.86, 0.04];
const NOD_RAD = 0.18;
const COS_NOD = Math.cos(NOD_RAD);
const SIN_NOD = Math.sin(NOD_RAD);

function toWorldHead(lx: number, ly: number, lz: number): Vec3 {
  return [
    HEAD_CENTER[0] + lx,
    HEAD_CENTER[1] + ly * COS_NOD - lz * SIN_NOD,
    HEAD_CENTER[2] + ly * SIN_NOD + lz * COS_NOD,
  ];
}

function stemCurve(t: number): Vec3 {
  return [
    0.08 * Math.sin(t * Math.PI * 2.0) * (1 - 0.55 * t),
    mix(-2.42, 0.72, t),
    -0.07 * Math.sin(t * Math.PI) + 0.015 * t,
  ];
}

function rosePetalPoint(
  theta: number,
  p: number,
  u: number,
  v: number,
): Vec3 {
  const r0 = mix(0.11, 0.44, Math.pow(p, 0.85));
  const y0 = mix(-0.04, -0.14, p);
  const petalH = mix(0.46, 0.84, Math.pow(p, 0.72));
  const lean = mix(0.14, 1.1, Math.pow(p, 0.92));
  const halfArc = mix(0.56, 0.72, p);

  const arcScale = Math.sin(
    Math.pow(clamp(v, 0.005, 0.995), 0.55) * Math.PI * 0.86 + 0.22,
  );
  const phi = theta + u * halfArc * arcScale;
  const topMargin = 1 - 0.16 * u * u + 0.025 * Math.cos(u * Math.PI * 2);
  const vEff = v * topMargin;

  const bowl = 0.13 * Math.sin(v * Math.PI) * (1 - 0.28 * u * u);
  const reflex =
    smoothstep(0.22, 1.0, p) *
    0.22 *
    Math.pow(smoothstep(0.52, 1.0, v), 1.5) *
    (0.75 + 0.25 * u * u);

  const radial = r0 + vEff * petalH * Math.sin(lean) + bowl + reflex;
  const yLocal = y0 + vEff * petalH * Math.cos(lean) - 0.09 * reflex;

  return toWorldHead(
    radial * Math.cos(phi),
    yLocal,
    radial * Math.sin(phi),
  );
}

function roseLeafPoint(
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
  const yArch = 0.24 * Math.sin(v * Math.PI * 0.76) - 0.22 * v * v;
  const serration = 1 + 0.085 * Math.sin(v * Math.PI * 10) * Math.sin(v * Math.PI);
  const widthShape =
    Math.sin(Math.pow(clamp(v, 0.002, 0.998), 0.65) * Math.PI) * serration;
  const lateral = u * maxWidth * 0.5 * widthShape;
  const vFold = 0.036 * Math.abs(u) * Math.sin(v * Math.PI);

  return [
    anchor[0] + dirX * reach + sideX * lateral,
    anchor[1] + yArch + vFold,
    anchor[2] + dirZ * reach + sideZ * lateral,
  ];
}

function generateRosePoints(
  budget: number,
  palette: FlowerPalette,
): WordInstanceSpec[] {
  if (!Number.isFinite(budget) || budget <= 0) {
    return [];
  }

  const targetBudget = Math.floor(budget);
  const [centerCount, petalCount, stemCount, leafCount] = allocateBudgets(
    targetBudget,
    [0.13, 0.64, 0.11, 0.12],
  );
  const rng = createRng(0x205e77a1);
  const instances: WordInstanceSpec[] = [];
  let tokenIdx = 0;

  // Tightly spiraled inner velvet bud coils
  const budCoils = 5;
  let remainingCenter = centerCount;
  for (let b = 0; b < budCoils; b++) {
    const count =
      b === budCoils - 1
        ? Math.max(0, remainingCenter)
        : Math.min(
            remainingCenter,
            Math.max(1, Math.round(remainingCenter / (budCoils - b))),
          );
    if (count <= 0) {
      continue;
    }
    remainingCenter -= count;
    const bp = b / (budCoils - 1);
    const theta0 = b * GOLDEN_ANGLE;

    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const v = clamp(Math.floor(t * 6) / 6 + (rng() - 0.5) * 0.14, 0.04, 0.98);
      const u = clamp((i % 2 === 0 ? 1 : -1) * mix(0.08, 0.92, rng()), -0.95, 0.95);

      const phi = theta0 + u * 0.98 * (1 - 0.25 * v);
      const r =
        mix(0.025, 0.145, bp) *
        (0.45 + 0.65 * Math.sin(v * Math.PI * 0.85)) *
        (1 - 0.38 * smoothstep(0.68, 1.0, v));
      const yLocal = -0.02 + v * mix(0.32, 0.39, bp);
      const pos = toWorldHead(r * Math.cos(phi), yLocal, r * Math.sin(phi));

      const normal = normalizeVec3([Math.cos(phi), 0.32, Math.sin(phi)]);
      const tangent: Vec3 = [-Math.sin(phi), 0.2, Math.cos(phi)];
      const shade = mix(0.84, 1.08, 0.5 * v + 0.5 * bp);

      instances.push({
        startPos: sampleCloudPos(rng),
        targetPos: pos,
        orient: quatFromFrame(tangent, normal),
        part: 'center',
        color: mixRgb(palette.center, palette.petalInner, 0.45 * bp + 0.35 * v, shade),
        bloomDelay: mix(0.0, 0.22, 0.5 * bp + 0.5 * v),
        swayWeight: mix(0.28, 0.44, v),
        scale: mix(0.55, 0.72, 0.5 * bp + 0.5 * v),
        tokenIndexHint: tokenIdx++,
      });
    }
  }

  // Slender S-curved stem with rose-hip flare and subtle thorn spurs
  const thornHeights = [0.22, 0.38, 0.54, 0.69, 0.81];
  const thornBudget = Math.min(thornHeights.length * 3, Math.floor(stemCount * 0.08));
  const shaftCount = Math.max(1, stemCount - thornBudget);

  for (let i = 0; i < shaftCount; i++) {
    const t = shaftCount === 1 ? 0 : i / (shaftCount - 1);
    const center = stemCurve(t);
    const phi = i * GOLDEN_ANGLE;
    const radius =
      mix(0.052, 0.04, t) + 0.11 * Math.pow(smoothstep(0.86, 1.0, t), 1.5);
    const nx = Math.cos(phi);
    const nz = Math.sin(phi);
    const normal = normalizeVec3([nx, t > 0.88 ? -0.25 : 0.08, nz]);
    const tangent: Vec3 = [-nz, 0.42, nx];
    const shade = mix(0.84, 1.06, 0.5 * t + 0.5 * rng());

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [center[0] + nx * radius, center[1], center[2] + nz * radius],
      orient: quatFromFrame(tangent, normal),
      part: 'stem',
      color: mixRgb(palette.stem, palette.leaf, 0.2 * t, shade),
      bloomDelay: mix(0.22, 0.42, t),
      swayWeight: i === 0 ? 0 : smoothstep(0.0, 1.0, t) * 0.34,
      scale: mix(0.56, 0.72, t),
      tokenIndexHint: tokenIdx++,
    });
  }

  for (let i = 0; i < thornBudget; i++) {
    const thIdx = i % thornHeights.length;
    const t = thornHeights[thIdx];
    const frac = ((i - thIdx) / thornHeights.length + 0.5) / 3;
    const center = stemCurve(t);
    const phi = thIdx * 2.1 + 0.4;
    const reach = mix(0.048, 0.11, frac);
    const normal = normalizeVec3([Math.cos(phi), 0.25, Math.sin(phi)]);
    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [
        center[0] + Math.cos(phi) * reach,
        center[1] + 0.015 * frac,
        center[2] + Math.sin(phi) * reach,
      ],
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'stem',
      color: mixRgb(palette.stem, palette.center, 0.18 * frac, 0.92),
      bloomDelay: mix(0.26, 0.4, t),
      swayWeight: smoothstep(0.0, 1.0, t) * 0.34,
      scale: mix(0.55, 0.62, frac),
      tokenIndexHint: tokenIdx++,
    });
  }

  // Three serrated ovate rose leaves
  const leafConfigs = [
    { attachT: 0.3, azimuth: 0.25, length: 0.84, width: 0.4 },
    { attachT: 0.49, azimuth: Math.PI - 0.32, length: 0.8, width: 0.38 },
    { attachT: 0.67, azimuth: -Math.PI * 0.55, length: 0.72, width: 0.34 },
  ] as const;

  const eps = 0.015;
  for (let li = 0; li < leafConfigs.length; li++) {
    const cfg = leafConfigs[li];
    const count =
      li === leafConfigs.length - 1
        ? leafCount - Math.floor(leafCount / 3) * 2
        : Math.floor(leafCount / 3);
    const rows = Math.max(2, Math.round(Math.sqrt(count * 1.4)));
    const interiorTarget = Math.max(1, Math.floor(count * 0.85));
    let emitted = 0;

    const emitLeafPoint = (u: number, v: number): void => {
      const p = roseLeafPoint(cfg.attachT, cfg.azimuth, cfg.length, cfg.width, u, v);
      const pU = roseLeafPoint(
        cfg.attachT,
        cfg.azimuth,
        cfg.length,
        cfg.width,
        clamp(u + eps, -1, 1),
        v,
      );
      const pV = roseLeafPoint(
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

      const shade = mix(0.84, 1.08, 0.55 * v + 0.45 * Math.abs(u));
      instances.push({
        startPos: sampleCloudPos(rng),
        targetPos: p,
        orient: quatFromFrame(dV, normal),
        part: 'leaf',
        color: mixRgb(palette.stem, palette.leaf, clamp(0.35 + 0.65 * v, 0, 1), shade),
        bloomDelay: mix(0.28, 0.46, v),
        swayWeight: mix(0.24, 0.84, v),
        scale: mix(0.64, 0.88, v),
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
      const u = side * mix(0.88, 0.98, rng());
      emitLeafPoint(u, v);
    }
  }

  // 34 overlapping phyllotaxis spiral rose petals (inner bud -> reflexed outer lip)
  const totalPetals = 34;
  let remainingPetals = petalCount;

  for (let k = 0; k < totalPetals; k++) {
    const p = k / (totalPetals - 1);
    const theta = k * GOLDEN_ANGLE;
    const count =
      k === totalPetals - 1
        ? Math.max(0, remainingPetals)
        : Math.min(
            remainingPetals,
            Math.max(
              0,
              Math.round((remainingPetals / (totalPetals - k)) * mix(0.8, 1.18, p)),
            ),
          );
    if (count <= 0) {
      continue;
    }
    remainingPetals -= count;

    const rows = Math.max(2, Math.round(Math.sqrt(count * 0.9)));
    const interiorTarget = Math.max(1, Math.floor(count * 0.82));
    let emitted = 0;

    const emitPetalPoint = (u: number, v: number): void => {
      const pos = rosePetalPoint(theta, p, u, v);
      const posU = rosePetalPoint(theta, p, clamp(u + eps, -1, 1), v);
      const posV = rosePetalPoint(theta, p, u, clamp(v + eps, 0, 1));
      const dU: Vec3 = [posU[0] - pos[0], posU[1] - pos[1], posU[2] - pos[2]];
      const dV: Vec3 = [posV[0] - pos[0], posV[1] - pos[1], posV[2] - pos[2]];

      let normal = normalizeVec3(cross(dU, dV));
      const outwardDir: Vec3 = [
        pos[0] - HEAD_CENTER[0],
        0.15,
        pos[2] - HEAD_CENTER[2],
      ];
      const dotOut =
        normal[0] * outwardDir[0] +
        normal[1] * outwardDir[1] +
        normal[2] * outwardDir[2];
      if (dotOut < 0) {
        normal = [-normal[0], -normal[1], -normal[2]];
      }

      const colorT = clamp(0.62 * p + 0.38 * v, 0, 1);
      const shade = mix(0.86, 1.07, 0.35 * v + 0.45 * p + 0.2 * Math.abs(u));

      instances.push({
        startPos: sampleCloudPos(rng),
        targetPos: pos,
        orient: quatFromFrame(dU, normal),
        part: 'petal',
        color: mixRgb(palette.petalInner, palette.petalOuter, colorT, shade),
        bloomDelay: mix(0.42, 0.95, 0.62 * p + 0.38 * v),
        swayWeight: mix(0.32, 1.0, 0.4 * p + 0.6 * v),
        scale: mix(0.64, 1.28, 0.55 * p + 0.45 * v),
        tokenIndexHint: tokenIdx++,
      });
      emitted++;
    };

    for (let r = 0; r < rows && emitted < interiorTarget; r++) {
      const vBase = (r + 0.5) / rows;
      const wFactor = 0.45 + 0.75 * Math.sin(Math.pow(vBase, 0.6) * Math.PI * 0.9);
      const cols = Math.max(1, Math.round((interiorTarget / rows) * wFactor));
      for (let c = 0; c < cols && emitted < interiorTarget; c++) {
        const v = clamp(vBase + (rng() - 0.5) * (0.48 / rows), 0.04, 0.99);
        const uBase = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
        const u = clamp(uBase * 0.88 + (rng() - 0.5) * 0.14, -0.96, 0.96);
        emitPetalPoint(u, v);
      }
    }

    const rimNeeded = count - emitted;
    for (let m = 0; m < rimNeeded; m++) {
      const frac = (m + 0.5) / Math.max(1, rimNeeded);
      // Trace the curved upper rose lip and side edges cleanly
      if (frac < 0.65) {
        const u = mix(-0.92, 0.92, frac / 0.65);
        const v = mix(0.88, 0.99, rng());
        emitPetalPoint(u, v);
      } else {
        const side = m % 2 === 0 ? -1 : 1;
        const v = mix(0.25, 0.94, (frac - 0.65) / 0.35);
        emitPetalPoint(side * mix(0.88, 0.97, rng()), v);
      }
    }
  }

  return instances.slice(0, targetBudget);
}

export const roseDefinition: FlowerDefinition = {
  id: 'rose',
  name: 'Rose',
  subtitle: 'Spiral cupped petals unfurling around a velvet bud core',
  defaultTokens: {
    center: ['bud', 'heart', 'rose'],
    petal: ['rose', 'love', 'petal', 'velvet', 'bloom'],
    stem: ['stem', 'thorn', 'grow'],
    leaf: ['leaf', 'garden', 'green'],
    wrap: ['paper'],
    butterfly: ['fly'],
  },
  codeLines: [
    'const totalPetals = 34;',
    'for (let k = 0; k < totalPetals; k++) {',
    '  const p = k / (totalPetals - 1);',
    '  const theta = k * GOLDEN_ANGLE;',
    '  const lean = mix(0.14, 1.1, pow(p, 0.92));',
    '  const r0 = mix(0.11, 0.44, pow(p, 0.85));',
    '  const bowl = 0.13 * sin(v * PI);',
    '  const reflex = smoothstep(0.22, 1, p) * 0.22 * pow(v, 1.5);',
    '  const phi = theta + u * halfArc * sin(pow(v, 0.55) * 2.7);',
    '  const radial = r0 + v * petalH * sin(lean) + bowl + reflex;',
    '  const height = y0 + v * petalH * cos(lean) - 0.09 * reflex;',
    '  emitRosePetal(radial * cos(phi), height, radial * sin(phi));',
    '}',
    'emitSerratedLeaves(stemCurve, 3);',
  ],
  generatePoints: generateRosePoints,
};
