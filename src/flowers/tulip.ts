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

function stemCurve(t: number): Vec3 {
  return [
    0.045 * Math.sin(t * Math.PI),
    mix(-2.45, 0.58, t),
    -0.035 * Math.sin(t * Math.PI * 0.85),
  ];
}

function tulipPetalPoint(
  baseAngle: number,
  whorl: number,
  u: number,
  v: number,
): Vec3 {
  const rBase = whorl === 0 ? 0.13 : 0.17;
  const rBelly = whorl === 0 ? 0.55 : 0.65;
  const rTip = whorl === 0 ? 0.37 : 0.46;
  const yBase = whorl === 0 ? 0.58 : 0.55;
  const yTop = whorl === 0 ? 1.84 : 1.86;
  const halfArc = whorl === 0 ? 0.86 : 0.9;

  const rMid = mix(rBase, rBelly, smoothstep(0.0, 0.48, v));
  const r =
    mix(rMid, rTip, smoothstep(0.48, 1.0, v)) +
    0.025 * Math.sin(v * Math.PI) +
    0.065 * (1 - u * u) * Math.sin(v * Math.PI);

  const span =
    halfArc *
    Math.sin(Math.pow(clamp(v, 0.004, 0.996), 0.55) * Math.PI * 0.94 + 0.14);
  const phi = baseAngle + u * span;
  const y =
    mix(yBase, yTop, Math.pow(v, 0.92)) -
    0.055 * u * u * smoothstep(0.5, 1.0, v);
  const cupCenter = stemCurve(1.0);

  return [
    cupCenter[0] + r * Math.cos(phi),
    y,
    cupCenter[2] + r * Math.sin(phi),
  ];
}

function tulipLeafPoint(
  attachT: number,
  azimuth: number,
  heightSpan: number,
  maxFlare: number,
  u: number,
  v: number,
): Vec3 {
  const stemT = clamp(attachT + v * 0.42, 0, 0.92);
  const stemPt = stemCurve(stemT);
  const stemRad = mix(0.066, 0.054, stemT);

  const flare = maxFlare * Math.pow(smoothstep(0.2, 1.0, v), 1.15);
  const twist = azimuth + 0.18 * v;
  const dirX = Math.cos(twist);
  const dirZ = Math.sin(twist);

  // Sheath wraps around the lower stem then flattens into a broad lanceolate blade
  const sheathFactor = 1 - smoothstep(0.18, 0.52, v);
  const wrapArc = mix(0.52, 1.25, sheathFactor);
  const bladeWidth = 0.21 * Math.sin(Math.pow(clamp(v, 0.003, 0.997), 0.7) * Math.PI);

  const centerR = stemRad + 0.02 + flare;
  const phi = twist + u * wrapArc * sheathFactor;
  const sideX = -dirZ;
  const sideZ = dirX;

  const flatX = stemPt[0] + dirX * centerR + sideX * u * bladeWidth;
  const flatZ = stemPt[2] + dirZ * centerR + sideZ * u * bladeWidth;
  const wrapX = stemPt[0] + Math.cos(phi) * (stemRad + 0.028 + flare);
  const wrapZ = stemPt[2] + Math.sin(phi) * (stemRad + 0.028 + flare);

  const x = mix(flatX, wrapX, sheathFactor);
  const z = mix(flatZ, wrapZ, sheathFactor);

  const baseAnchor = stemCurve(attachT);
  const y =
    mix(baseAnchor[1], baseAnchor[1] + heightSpan, Math.sin(v * Math.PI * 0.54)) -
    0.16 * Math.pow(smoothstep(0.74, 1.0, v), 1.6) +
    0.032 * Math.abs(u) * (1 - sheathFactor);

  return [x, y, z];
}

function generateTulipPoints(
  budget: number,
  palette: FlowerPalette,
): WordInstanceSpec[] {
  if (!Number.isFinite(budget) || budget <= 0) {
    return [];
  }

  const targetBudget = Math.floor(budget);
  const [centerCount, petalCount, stemCount, leafCount] = allocateBudgets(
    targetBudget,
    [0.1, 0.6, 0.12, 0.18],
  );
  const rng = createRng(0x71c19a05);
  const instances: WordInstanceSpec[] = [];
  let tokenIdx = 0;

  // Central 3-lobed pistil and 6 curved stamens with anther caps
  const cupBase = stemCurve(1.0);
  const pistilCount = Math.max(1, Math.floor(centerCount * 0.24));
  const stamenTotal = Math.max(0, centerCount - pistilCount);

  for (let i = 0; i < pistilCount; i++) {
    const v = pistilCount === 1 ? 0.5 : i / (pistilCount - 1);
    const phi = i * GOLDEN_ANGLE;
    const r = mix(0.03, 0.056, smoothstep(0.7, 1.0, v));
    const y = mix(0.64, 1.33, v);
    const normal = normalizeVec3([Math.cos(phi), 0.25, Math.sin(phi)]);
    const shade = mix(0.84, 1.08, v);

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [cupBase[0] + Math.cos(phi) * r, y, cupBase[2] + Math.sin(phi) * r],
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(palette.stem, palette.center, clamp(0.35 + 0.65 * v, 0, 1), shade),
      bloomDelay: mix(0.0, 0.2, v),
      swayWeight: mix(0.26, 0.44, v),
      scale: mix(0.55, 0.72, v),
      tokenIndexHint: tokenIdx++,
    });
  }

  for (let i = 0; i < stamenTotal; i++) {
    const s = i % 6;
    const v = clamp((Math.floor(i / 6) + 0.5) / Math.max(1, Math.ceil(stamenTotal / 6)), 0.02, 0.99);
    const basePhi = s * (Math.PI / 3) + Math.PI / 6;
    const filamentR = mix(0.05, 0.17, Math.sin(v * Math.PI * 0.65));
    const antherSwirl = i * GOLDEN_ANGLE;
    const antherThick = smoothstep(0.72, 0.96, v) * 0.028 * (1 - 0.5 * smoothstep(0.9, 1.0, v));
    const x =
      cupBase[0] +
      Math.cos(basePhi) * filamentR +
      Math.cos(antherSwirl) * antherThick;
    const z =
      cupBase[2] +
      Math.sin(basePhi) * filamentR +
      Math.sin(antherSwirl) * antherThick;
    const y = mix(0.66, 1.31, v);
    const normal = normalizeVec3([Math.cos(basePhi), 0.3, Math.sin(basePhi)]);
    const shade = mix(0.78, 1.1, smoothstep(0.65, 1.0, v));

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [x, y, z],
      orient: quatFromUnitVectors([0, 0, 1], normal),
      part: 'center',
      color: mixRgb(palette.center, palette.petalOuter, 0.22 * smoothstep(0.72, 1.0, v), shade),
      bloomDelay: mix(0.04, 0.22, v),
      swayWeight: mix(0.28, 0.48, v),
      scale: mix(0.55, 0.74, smoothstep(0.7, 1.0, v)),
      tokenIndexHint: tokenIdx++,
    });
  }

  // Smooth upright slightly arched stem
  for (let i = 0; i < stemCount; i++) {
    const t = stemCount === 1 ? 0 : i / (stemCount - 1);
    const center = stemCurve(t);
    const phi = i * GOLDEN_ANGLE;
    const radius =
      mix(0.066, 0.054, t) + 0.072 * Math.pow(smoothstep(0.88, 1.0, t), 1.4);
    const nx = Math.cos(phi);
    const nz = Math.sin(phi);
    const normal = normalizeVec3([nx, t > 0.9 ? -0.22 : 0.05, nz]);
    const tangent: Vec3 = [-nz, 0.42, nx];
    const shade = mix(0.84, 1.06, 0.5 * t + 0.5 * rng());

    instances.push({
      startPos: sampleCloudPos(rng),
      targetPos: [center[0] + nx * radius, center[1], center[2] + nz * radius],
      orient: quatFromFrame(tangent, normal),
      part: 'stem',
      color: mixRgb(palette.stem, palette.leaf, 0.18 * t, shade),
      bloomDelay: mix(0.22, 0.4, t),
      swayWeight: i === 0 ? 0 : smoothstep(0.0, 1.0, t) * 0.3,
      scale: mix(0.58, 0.74, t),
      tokenIndexHint: tokenIdx++,
    });
  }

  // Two tall lanceolate sheathing leaves wrapping the lower stem and flaring smoothly
  const leafSpecs = [
    { attachT: 0.05, azimuth: 0.32, heightSpan: 2.66, maxFlare: 0.84 },
    { attachT: 0.14, azimuth: Math.PI + 0.52, heightSpan: 2.46, maxFlare: 0.8 },
  ] as const;

  const eps = 0.015;
  for (let li = 0; li < leafSpecs.length; li++) {
    const cfg = leafSpecs[li];
    const count =
      li === leafSpecs.length - 1
        ? leafCount - Math.floor(leafCount / 2)
        : Math.floor(leafCount / 2);
    const rows = Math.max(3, Math.round(Math.sqrt(count * 2.1)));
    const interiorTarget = Math.max(1, Math.floor(count * 0.84));
    let emitted = 0;

    const emitLeafPoint = (u: number, v: number): void => {
      const p = tulipLeafPoint(
        cfg.attachT,
        cfg.azimuth,
        cfg.heightSpan,
        cfg.maxFlare,
        u,
        v,
      );
      const pU = tulipLeafPoint(
        cfg.attachT,
        cfg.azimuth,
        cfg.heightSpan,
        cfg.maxFlare,
        clamp(u + eps, -1, 1),
        v,
      );
      const pV = tulipLeafPoint(
        cfg.attachT,
        cfg.azimuth,
        cfg.heightSpan,
        cfg.maxFlare,
        u,
        clamp(v + eps, 0, 1),
      );
      const dU: Vec3 = [pU[0] - p[0], pU[1] - p[1], pU[2] - p[2]];
      const dV: Vec3 = [pV[0] - p[0], pV[1] - p[1], pV[2] - p[2]];
      let normal = normalizeVec3(cross(dU, dV));
      const outward: Vec3 = [Math.cos(cfg.azimuth), 0.35, Math.sin(cfg.azimuth)];
      if (
        normal[0] * outward[0] + normal[1] * outward[1] + normal[2] * outward[2] <
        0
      ) {
        normal = [-normal[0], -normal[1], -normal[2]];
      }

      const shade = mix(0.84, 1.08, 0.65 * v + 0.35 * Math.abs(u));
      instances.push({
        startPos: sampleCloudPos(rng),
        targetPos: p,
        orient: quatFromFrame(dV, normal),
        part: 'leaf',
        color: mixRgb(palette.stem, palette.leaf, clamp(0.28 + 0.72 * v, 0, 1), shade),
        bloomDelay: mix(0.25, 0.46, v),
        swayWeight: mix(0.06, 0.85, Math.pow(v, 1.15)),
        scale: mix(0.64, 0.96, v),
        tokenIndexHint: tokenIdx++,
      });
      emitted++;
    };

    for (let r = 0; r < rows && emitted < interiorTarget; r++) {
      const vBase = (r + 0.5) / rows;
      const wFactor = 0.45 + 0.8 * Math.sin(Math.pow(vBase, 0.7) * Math.PI);
      const cols = Math.max(1, Math.round((interiorTarget / rows) * wFactor));
      for (let c = 0; c < cols && emitted < interiorTarget; c++) {
        const v = clamp(vBase + (rng() - 0.5) * (0.48 / rows), 0.03, 0.98);
        const uBase = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
        const u = clamp(uBase * 0.88 + (rng() - 0.5) * 0.14, -0.96, 0.96);
        emitLeafPoint(u, v);
      }
    }

    const rimNeeded = count - emitted;
    for (let k = 0; k < rimNeeded; k++) {
      const side = k % 2 === 0 ? -1 : 1;
      const v = clamp(mix(0.12, 0.99, (k + 0.5) / Math.max(1, rimNeeded)), 0.05, 0.995);
      emitLeafPoint(side * mix(0.86, 0.97, rng()), v);
    }
  }

  // Six broad overlapping concave goblet tepals (3 inner + 3 outer offset by 60 deg)
  const totalTepals = 6;
  let remainingPetals = petalCount;

  for (let idx = 0; idx < totalTepals; idx++) {
    const whorl = idx < 3 ? 0 : 1;
    const localIdx = idx % 3;
    const baseAngle = whorl * (Math.PI / 3) + localIdx * ((Math.PI * 2) / 3);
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

    const rows = Math.max(4, Math.round(Math.sqrt(count * 1.15)));
    const interiorTarget = Math.max(1, Math.floor(count * 0.84));
    let emitted = 0;

    const emitPetalPoint = (u: number, v: number): void => {
      const pos = tulipPetalPoint(baseAngle, whorl, u, v);
      const posU = tulipPetalPoint(baseAngle, whorl, clamp(u + eps, -1, 1), v);
      const posV = tulipPetalPoint(baseAngle, whorl, u, clamp(v + eps, 0, 1));
      const dU: Vec3 = [posU[0] - pos[0], posU[1] - pos[1], posU[2] - pos[2]];
      const dV: Vec3 = [posV[0] - pos[0], posV[1] - pos[1], posV[2] - pos[2]];

      let normal = normalizeVec3(cross(dU, dV));
      const outward: Vec3 = [pos[0] - cupBase[0], 0.12, pos[2] - cupBase[2]];
      if (
        normal[0] * outward[0] + normal[1] * outward[1] + normal[2] * outward[2] <
        0
      ) {
        normal = [-normal[0], -normal[1], -normal[2]];
      }

      const colorT = clamp(0.14 * whorl + 0.78 * v + 0.1 * Math.abs(u), 0, 1);
      const shade = mix(0.88, 1.07, 0.65 * v + 0.2 * whorl + 0.15 * rng());

      instances.push({
        startPos: sampleCloudPos(rng),
        targetPos: pos,
        orient: quatFromFrame(dU, normal),
        part: 'petal',
        color: mixRgb(palette.petalInner, palette.petalOuter, colorT, shade),
        bloomDelay: whorl === 0 ? mix(0.42, 0.78, v) : mix(0.55, 0.96, v),
        swayWeight: mix(0.32, 1.0, Math.pow(v, 1.15)),
        scale: mix(0.68, 1.3, 0.22 * whorl + 0.78 * v),
        tokenIndexHint: tokenIdx++,
      });
      emitted++;
    };

    for (let r = 0; r < rows && emitted < interiorTarget; r++) {
      const vBase = (r + 0.5) / rows;
      const wFactor = 0.42 + 0.78 * Math.sin(Math.pow(vBase, 0.55) * Math.PI * 0.94);
      const cols = Math.max(1, Math.round((interiorTarget / rows) * wFactor));
      for (let c = 0; c < cols && emitted < interiorTarget; c++) {
        const v = clamp(vBase + (rng() - 0.5) * (0.45 / rows), 0.03, 0.99);
        const uBase = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
        const u = clamp(uBase * 0.88 + (rng() - 0.5) * 0.12, -0.96, 0.96);
        emitPetalPoint(u, v);
      }
    }

    const rimNeeded = count - emitted;
    for (let m = 0; m < rimNeeded; m++) {
      const frac = (m + 0.5) / Math.max(1, rimNeeded);
      if (frac < 0.55) {
        const u = mix(-0.9, 0.9, frac / 0.55);
        emitPetalPoint(u, mix(0.9, 0.99, rng()));
      } else {
        const side = m % 2 === 0 ? -1 : 1;
        const v = mix(0.18, 0.95, (frac - 0.55) / 0.45);
        emitPetalPoint(side * mix(0.88, 0.97, rng()), v);
      }
    }
  }

  return instances.slice(0, targetBudget);
}

export const tulipDefinition: FlowerDefinition = {
  id: 'tulip',
  name: 'Tulip',
  subtitle: 'Six overlapping goblet petals rising from sheathing leaves',
  defaultTokens: {
    center: ['stamen', 'core', 'tulip'],
    petal: ['tulip', 'spring', 'petal', 'grace', 'bloom'],
    stem: ['stem', 'rise', 'spring'],
    leaf: ['leaf', 'blade', 'green'],
    wrap: ['paper'],
    butterfly: ['fly'],
  },
  codeLines: [
    'for (let whorl = 0; whorl < 2; whorl++) {',
    '  const offset = whorl * (PI / 3);',
    '  for (let i = 0; i < 3; i++) {',
    '    const baseAngle = offset + i * ((PI * 2) / 3);',
    '    const belly = whorl === 0 ? 0.55 : 0.65;',
    '    const tip = whorl === 0 ? 0.37 : 0.46;',
    '    const rMid = mix(rBase, belly, smoothstep(0, 0.48, v));',
    '    const r = mix(rMid, tip, smoothstep(0.48, 1, v));',
    '    const y = mix(yBase, yTop, pow(v, 0.92)) - 0.055 * u * u;',
    '    emitGobletTepal(baseAngle + u * span(v), r, y);',
    '  }',
    '}',
    'emitStamenRing(6, 0.17, 0.66, 1.31);',
    'emitSheathingLeaves(2, -2.28, 0.52);',
  ],
  generatePoints: generateTulipPoints,
};
