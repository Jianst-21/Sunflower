import { describe, expect, it } from 'vitest';
import {
  GOLDEN_ANGLE,
  clamp,
  easeOutCubic,
  lerp,
  mix,
  normalizeVec3,
  quatFromUnitVectors,
  smoothstep,
  type Quat,
  type Vec3,
} from './math';

function rotateVec3ByQuat(v: Vec3, q: Quat): Vec3 {
  const [vx, vy, vz] = v;
  const [qx, qy, qz, qw] = q;

  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);

  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

function quatNormSq(q: Quat): number {
  return q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
}

describe('core/math', () => {
  it('defines GOLDEN_ANGLE accurately', () => {
    expect(GOLDEN_ANGLE).toBeCloseTo(Math.PI * (3 - Math.sqrt(5)), 12);
  });

  describe('clamp', () => {
    it('clamps values below min, above max, and preserves in-range values', () => {
      expect(clamp(-5, 0, 10)).toBe(0);
      expect(clamp(15, 0, 10)).toBe(10);
      expect(clamp(4.5, 0, 10)).toBe(4.5);
    });

    it('returns finite fallback instead of NaN when input or bounds are NaN', () => {
      const result = clamp(Number.NaN, 0, 1);
      expect(Number.isNaN(result)).toBe(false);
      expect(result).toBe(0);
      expect(clamp(0.5, Number.NaN, 1)).toBe(0.5);
    });
  });

  describe('smoothstep', () => {
    it('interpolates smoothly between edge0 and edge1 and clamps outside', () => {
      expect(smoothstep(0, 1, -0.5)).toBe(0);
      expect(smoothstep(0, 1, 0)).toBe(0);
      expect(smoothstep(0, 1, 0.25)).toBeCloseTo(0.15625, 6);
      expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5, 6);
      expect(smoothstep(0, 1, 0.75)).toBeCloseTo(0.84375, 6);
      expect(smoothstep(0, 1, 1)).toBe(1);
      expect(smoothstep(0, 1, 1.5)).toBe(1);
    });

    it('guards equal edges and NaN inputs without returning NaN', () => {
      expect(smoothstep(0.5, 0.5, 0.2)).toBe(0);
      expect(smoothstep(0.5, 0.5, 0.5)).toBe(1);
      expect(smoothstep(0.5, 0.5, 0.8)).toBe(1);
      expect(Number.isNaN(smoothstep(0.5, 0.5, 0.5))).toBe(false);
      expect(smoothstep(0, 1, Number.NaN)).toBe(0);
    });
  });

  describe('mix', () => {
    it('interpolates and clamps t to [0, 1]', () => {
      expect(mix(10, 20, -1)).toBe(10);
      expect(mix(10, 20, 0)).toBe(10);
      expect(mix(10, 20, 0.25)).toBe(12.5);
      expect(mix(10, 20, 1)).toBe(20);
      expect(mix(10, 20, 2)).toBe(20);
    });
  });

  describe('lerp', () => {
    it('performs unclamped linear interpolation', () => {
      expect(lerp(10, 20, 0)).toBe(10);
      expect(lerp(10, 20, 0.5)).toBe(15);
      expect(lerp(10, 20, 1)).toBe(20);
      expect(lerp(10, 20, -0.5)).toBe(5);
      expect(lerp(10, 20, 1.5)).toBe(25);
    });
  });

  describe('easeOutCubic', () => {
    it('clamps t to [0, 1] and applies cubic ease-out', () => {
      expect(easeOutCubic(-0.2)).toBe(0);
      expect(easeOutCubic(0)).toBe(0);
      expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 6);
      expect(easeOutCubic(1)).toBe(1);
      expect(easeOutCubic(1.5)).toBe(1);
    });
  });

  describe('normalizeVec3', () => {
    it('normalizes non-zero vectors to unit length', () => {
      const n = normalizeVec3([3, 4, 0]);
      expect(n[0]).toBeCloseTo(0.6, 6);
      expect(n[1]).toBeCloseTo(0.8, 6);
      expect(n[2]).toBeCloseTo(0, 6);
      expect(Math.hypot(n[0], n[1], n[2])).toBeCloseTo(1, 6);
    });

    it('falls back to [0, 1, 0] for zero-length or NaN vectors', () => {
      expect(normalizeVec3([0, 0, 0])).toEqual([0, 1, 0]);
      expect(normalizeVec3([Number.NaN, 1, 0])).toEqual([0, 1, 0]);
    });
  });

  describe('quatFromUnitVectors', () => {
    it('rotates orthogonal unit vectors accurately', () => {
      const from: Vec3 = [0, 1, 0];
      const to: Vec3 = [1, 0, 0];
      const q = quatFromUnitVectors(from, to);

      expect(quatNormSq(q)).toBeCloseTo(1, 6);
      const rotated = rotateVec3ByQuat(from, q);
      expect(rotated[0]).toBeCloseTo(to[0], 5);
      expect(rotated[1]).toBeCloseTo(to[1], 5);
      expect(rotated[2]).toBeCloseTo(to[2], 5);
    });

    it('returns unit identity-equivalent quaternion for parallel vectors (dot > 0.999999)', () => {
      const from: Vec3 = [0, 1, 0];
      const to: Vec3 = [0, 1, 0];
      const q = quatFromUnitVectors(from, to);

      expect(quatNormSq(q)).toBeCloseTo(1, 6);
      const rotated = rotateVec3ByQuat(from, q);
      expect(rotated[0]).toBeCloseTo(to[0], 5);
      expect(rotated[1]).toBeCloseTo(to[1], 5);
      expect(rotated[2]).toBeCloseTo(to[2], 5);
    });

    it('handles anti-parallel unit vectors (dot < -0.999999) along axes and diagonals', () => {
      const pairs: Array<[Vec3, Vec3]> = [
        [
          [1, 0, 0],
          [-1, 0, 0],
        ],
        [
          [0, 1, 0],
          [0, -1, 0],
        ],
        [
          [0, 0, 1],
          [0, 0, -1],
        ],
        [normalizeVec3([1, 2, -3]), normalizeVec3([-1, -2, 3])],
      ];

      for (const [from, to] of pairs) {
        const q = quatFromUnitVectors(from, to);
        expect(quatNormSq(q)).toBeCloseTo(1, 6);
        const rotated = rotateVec3ByQuat(from, q);
        expect(rotated[0]).toBeCloseTo(to[0], 5);
        expect(rotated[1]).toBeCloseTo(to[1], 5);
        expect(rotated[2]).toBeCloseTo(to[2], 5);
      }
    });

    it('rotates arbitrary oblique and near-parallel unit vectors without NaN on zero inputs', () => {
      const from = normalizeVec3([0.3, 0.9, -0.2]);
      const to = normalizeVec3([-0.4, 0.2, 0.8]);
      const q = quatFromUnitVectors(from, to);

      expect(quatNormSq(q)).toBeCloseTo(1, 6);
      const rotated = rotateVec3ByQuat(from, q);
      expect(rotated[0]).toBeCloseTo(to[0], 5);
      expect(rotated[1]).toBeCloseTo(to[1], 5);
      expect(rotated[2]).toBeCloseTo(to[2], 5);

      const nearTo = normalizeVec3([1, 0.001, 0]);
      const nearQ = quatFromUnitVectors([1, 0, 0], nearTo);
      const nearRot = rotateVec3ByQuat([1, 0, 0], nearQ);
      expect(nearRot[0]).toBeCloseTo(nearTo[0], 6);
      expect(nearRot[1]).toBeCloseTo(nearTo[1], 6);
      expect(nearRot[2]).toBeCloseTo(nearTo[2], 6);

      const zeroQ = quatFromUnitVectors([0, 0, 0], [1, 0, 0]);
      expect(quatNormSq(zeroQ)).toBeCloseTo(1, 6);
      expect(zeroQ.every(Number.isFinite)).toBe(true);
    });
  });
});
