import {
  clamp,
  mix,
  normalizeVec3,
  quatFromUnitVectors,
  type Quat,
  type Vec3,
} from '../core/math';

export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function quatFromFrame(tangentHint: Vec3, normalInput: Vec3): Quat {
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

export function mixRgb(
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

export function sampleCloudPos(rng: () => number): Vec3 {
  const angle = rng() * Math.PI * 2;
  const radius = mix(4.5, 9.5, Math.sqrt(rng()));
  const height = mix(-4.0, 5.0, rng());
  return [
    Math.cos(angle) * radius,
    height,
    Math.sin(angle) * radius * 0.88,
  ];
}

export function allocateBudgets(
  budget: number,
  ratios: readonly [number, number, number, number],
): [number, number, number, number] {
  if (budget <= 0) {
    return [0, 0, 0, 0];
  }
  if (budget < 4) {
    return [budget >= 2 ? 1 : 0, 1, budget >= 3 ? 1 : 0, 0];
  }
  const c = Math.max(1, Math.floor(budget * ratios[0]));
  const s = Math.max(1, Math.floor(budget * ratios[2]));
  const l = Math.max(1, Math.floor(budget * ratios[3]));
  const p = Math.max(1, budget - c - s - l);
  return [c, p, s, l];
}

export function surfaceTangents(
  evalPoint: (u: number, v: number) => Vec3,
  u: number,
  v: number,
  eps = 0.015,
): { pos: Vec3; dU: Vec3; dV: Vec3 } {
  const pos = evalPoint(u, v);
  const uStep = u + eps <= 1 ? eps : -eps;
  const vStep = v + eps <= 1 ? eps : -eps;
  const posU = evalPoint(u + uStep, v);
  const posV = evalPoint(u, v + vStep);
  const uSign = uStep > 0 ? 1 : -1;
  const vSign = vStep > 0 ? 1 : -1;

  return {
    pos,
    dU: [
      (posU[0] - pos[0]) * uSign,
      (posU[1] - pos[1]) * uSign,
      (posU[2] - pos[2]) * uSign,
    ],
    dV: [
      (posV[0] - pos[0]) * vSign,
      (posV[1] - pos[1]) * vSign,
      (posV[2] - pos[2]) * vSign,
    ],
  };
}

export interface PatchSampleOptions {
  count: number;
  aspect: number;
  interiorRatio?: number;
  rimStyle?: 'sides' | 'cup-lip';
  widthAtV: (v: number) => number;
  rng: () => number;
  emit: (u: number, v: number) => void;
}

export function sampleSurfacePatch(options: PatchSampleOptions): void {
  const {
    count,
    aspect,
    interiorRatio = 0.85,
    rimStyle = 'sides',
    widthAtV,
    rng,
    emit,
  } = options;
  if (count <= 0) {
    return;
  }

  const rows = Math.max(2, Math.round(Math.sqrt(count * aspect)));
  const interiorTarget = Math.max(1, Math.floor(count * interiorRatio));
  let emitted = 0;

  for (let r = 0; r < rows && emitted < interiorTarget; r++) {
    const vBase = (r + 0.5) / rows;
    const wFactor = widthAtV(vBase);
    const cols = Math.max(1, Math.round((interiorTarget / rows) * wFactor));
    for (let c = 0; c < cols && emitted < interiorTarget; c++) {
      const v = clamp(vBase + (rng() - 0.5) * (0.48 / rows), 0.03, 0.99);
      const uBase = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
      const u = clamp(uBase * 0.88 + (rng() - 0.5) * 0.14, -0.96, 0.96);
      emit(u, v);
      emitted++;
    }
  }

  const rimNeeded = count - emitted;
  for (let m = 0; m < rimNeeded; m++) {
    const frac = (m + 0.5) / Math.max(1, rimNeeded);
    if (rimStyle === 'cup-lip' && frac < 0.6) {
      const u = mix(-0.91, 0.91, frac / 0.6);
      emit(u, mix(0.88, 0.99, rng()));
    } else if (rimStyle === 'cup-lip') {
      const side = m % 2 === 0 ? -1 : 1;
      const v = mix(0.2, 0.95, (frac - 0.6) / 0.4);
      emit(side * mix(0.88, 0.97, rng()), v);
    } else {
      const side = m % 2 === 0 ? -1 : 1;
      const v = clamp(mix(0.12, 0.98, frac), 0.05, 0.995);
      emit(side * mix(0.86, 0.97, rng()), v);
    }
  }
}
