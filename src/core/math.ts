export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(min) || Number.isNaN(max)) {
    return Number.isFinite(value) ? value : 0;
  }
  const lo = min <= max ? min : max;
  const hi = min <= max ? max : min;
  if (Number.isNaN(value)) {
    return lo;
  }
  return Math.min(hi, Math.max(lo, value));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Number.isNaN(edge0) || Number.isNaN(edge1) || Number.isNaN(x)) {
    return 0;
  }
  if (edge1 === edge0) {
    return x < edge0 ? 0 : 1;
  }
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function mix(a: number, b: number, t: number): number {
  const c = clamp(t, 0, 1);
  return a + (b - a) * c;
}

export function lerp(a: number, b: number, t: number): number {
  if (Number.isNaN(t)) {
    return a;
  }
  return a + (b - a) * t;
}

export function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) ** 3;
}

export function normalizeVec3(v: Vec3): Vec3 {
  const [x, y, z] = v;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return [0, 1, 0];
  }
  const len = Math.hypot(x, y, z);
  if (len === 0 || !Number.isFinite(len)) {
    return [0, 1, 0];
  }
  return [x / len, y / len, z / len];
}

export function quatFromUnitVectors(from: Vec3, to: Vec3): Quat {
  const a = normalizeVec3(from);
  const b = normalizeVec3(to);

  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (dot >= 1 - 1e-12) {
    return [0, 0, 0, 1];
  }

  if (dot < -0.999999) {
    const axis =
      Math.abs(a[0]) > Math.abs(a[2])
        ? normalizeVec3([-a[1], a[0], 0])
        : normalizeVec3([0, -a[2], a[1]]);
    return [axis[0], axis[1], axis[2], 0];
  }

  const cx = a[1] * b[2] - a[2] * b[1];
  const cy = a[2] * b[0] - a[0] * b[2];
  const cz = a[0] * b[1] - a[1] * b[0];
  const w = 1 + dot;
  const len = Math.hypot(cx, cy, cz, w);
  if (len === 0 || !Number.isFinite(len)) {
    return [0, 0, 0, 1];
  }
  return [cx / len, cy / len, cz / len, w / len];
}
