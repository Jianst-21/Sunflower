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

function rosePetalPoint(theta: number, p: number, u: number, v: number): Vec3 {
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

  return toWorldHead(radial * Math.cos(phi), yLocal, radial * Math.sin(phi));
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
  bloomCount: BloomCount = 1,
): WordInstanceSpec[] {
  if (bloomCount === 3 || bloomCount === 5) {
    return generateMultiBloomPoints('rose', bloomCount, budget, palette);
  }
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
            Math.max(0, Math.round(remainingCenter / (budCoils - b))),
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
  const thornBudget =
    stemCount <= 0
      ? 0
      : Math.min(thornHeights.length * 3, Math.floor(stemCount * 0.08));
  const shaftCount = stemCount <= 0 ? 0 : Math.max(1, stemCount - thornBudget);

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
      interiorRatio: 0.85,
      widthAtV: (v) => 0.45 + 0.85 * Math.sin(v * Math.PI),
      rng,
      emit: (u, v) => {
        const { pos, dU, dV } = surfaceTangents(
          (su, sv) =>
            roseLeafPoint(cfg.attachT, cfg.azimuth, cfg.length, cfg.width, su, sv),
          u,
          v,
        );
        let normal = normalizeVec3(cross(dU, dV));
        if (normal[1] < 0) {
          normal = [-normal[0], -normal[1], -normal[2]];
        }
        const shade = mix(0.84, 1.08, 0.55 * v + 0.45 * Math.abs(u));
        instances.push({
          startPos: sampleCloudPos(rng),
          targetPos: pos,
          orient: quatFromFrame(dV, normal),
          part: 'leaf',
          color: mixRgb(palette.stem, palette.leaf, clamp(0.35 + 0.65 * v, 0, 1), shade),
          bloomDelay: mix(0.28, 0.46, v),
          swayWeight: mix(0.24, 0.84, v),
          scale: mix(0.64, 0.88, v),
          tokenIndexHint: tokenIdx++,
        });
      },
    });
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

    sampleSurfacePatch({
      count,
      aspect: 0.9,
      interiorRatio: 0.82,
      rimStyle: 'cup-lip',
      widthAtV: (v) => 0.45 + 0.75 * Math.sin(Math.pow(v, 0.6) * Math.PI * 0.9),
      rng,
      emit: (u, v) => {
        const { pos, dU, dV } = surfaceTangents(
          (su, sv) => rosePetalPoint(theta, p, su, sv),
          u,
          v,
        );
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
      },
    });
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
