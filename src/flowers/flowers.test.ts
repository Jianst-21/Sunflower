import { describe, expect, it } from 'vitest';
import { resolvePalette } from './palettes';
import {
  FLOWER_REGISTRY,
  LIST_FLOWERS,
  getFlowerDefinition,
  isFlowerId,
} from './registry';
import { bouquetDefinition } from './bouquet';
import { lilyDefinition } from './lily';
import { roseDefinition } from './rose';
import { sunflowerDefinition } from './sunflower';
import { tulipDefinition } from './tulip';
import type { BotanicalPart, FlowerId, WordInstanceSpec } from './types';

const TEST_BUDGETS = [3000, 6000, 14000] as const;

const EXPECTED_ORDER: readonly FlowerId[] = [
  'sunflower',
  'rose',
  'lily',
  'tulip',
  'bouquet',
];

const ALL_TOKEN_KEYS: readonly BotanicalPart[] = [
  'center',
  'petal',
  'stem',
  'leaf',
  'wrap',
  'butterfly',
];

const BANNED_BUZZWORDS = [
  'unleash',
  'elevate',
  'cutting-edge',
  'seamless',
  'tapestry',
  'nestled',
  'delve',
  'testament',
] as const;

function collectSpecViolation(spec: WordInstanceSpec, index: number): string | null {
  if (spec.startPos.length !== 3 || spec.targetPos.length !== 3) {
    return `index ${index}: invalid position tuple length`;
  }
  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(spec.startPos[i]) || !Number.isFinite(spec.targetPos[i])) {
      return `index ${index}: non-finite coordinate`;
    }
  }

  const [tx, ty, tz] = spec.targetPos;
  if (tx < -2.2 || tx > 2.2 || ty < -2.6 || ty > 2.2 || tz < -2.2 || tz > 2.2) {
    return `index ${index}: targetPos out of framing bounds (${tx}, ${ty}, ${tz})`;
  }

  if (spec.orient.length !== 4 || !spec.orient.every(Number.isFinite)) {
    return `index ${index}: invalid quaternion`;
  }
  const quatLen = Math.hypot(
    spec.orient[0],
    spec.orient[1],
    spec.orient[2],
    spec.orient[3],
  );
  if (Math.abs(quatLen - 1) > 0.01) {
    return `index ${index}: non-unit quaternion length ${quatLen}`;
  }

  if (!Number.isFinite(spec.bloomDelay) || spec.bloomDelay < 0 || spec.bloomDelay > 1) {
    return `index ${index}: invalid bloomDelay ${spec.bloomDelay}`;
  }
  if (!Number.isFinite(spec.swayWeight) || spec.swayWeight < 0 || spec.swayWeight > 1) {
    return `index ${index}: invalid swayWeight ${spec.swayWeight}`;
  }
  if (!Number.isFinite(spec.scale) || spec.scale <= 0) {
    return `index ${index}: invalid scale ${spec.scale}`;
  }
  if (
    spec.color.length !== 3 ||
    spec.color.some((ch) => !Number.isFinite(ch) || ch < 0 || ch > 255)
  ) {
    return `index ${index}: invalid RGB color [${spec.color.join(', ')}]`;
  }
  if (!Number.isInteger(spec.tokenIndexHint) || spec.tokenIndexHint < 0) {
    return `index ${index}: invalid tokenIndexHint ${spec.tokenIndexHint}`;
  }

  if (spec.part === 'center' && spec.bloomDelay > 0.24) {
    return `index ${index}: center bloomDelay ${spec.bloomDelay} > 0.24`;
  }
  if (
    (spec.part === 'stem' || spec.part === 'leaf' || spec.part === 'wrap') &&
    (spec.bloomDelay < 0.2 || spec.bloomDelay > 0.5)
  ) {
    return `index ${index}: ${spec.part} bloomDelay ${spec.bloomDelay} out of [0.2, 0.5]`;
  }
  if (spec.part === 'petal' && (spec.bloomDelay < 0.4 || spec.bloomDelay > 0.98)) {
    return `index ${index}: petal bloomDelay ${spec.bloomDelay} out of [0.4, 0.98]`;
  }
  if (
    spec.part === 'butterfly' &&
    (spec.bloomDelay < 0.85 || spec.bloomDelay > 0.98)
  ) {
    return `index ${index}: butterfly bloomDelay ${spec.bloomDelay} out of [0.85, 0.98]`;
  }

  return null;
}

describe('flowers/registry and full catalog', () => {
  it('orders LIST_FLOWERS and populates FLOWER_REGISTRY consistently', () => {
    expect(LIST_FLOWERS).toEqual([
      sunflowerDefinition,
      roseDefinition,
      lilyDefinition,
      tulipDefinition,
      bouquetDefinition,
    ]);
    expect(LIST_FLOWERS.map((flower) => flower.id)).toEqual(EXPECTED_ORDER);

    for (const flower of LIST_FLOWERS) {
      expect(FLOWER_REGISTRY[flower.id]).toBe(flower);
    }
  });

  it('validates flower IDs with prototype safety and falls back to sunflowerDefinition', () => {
    for (const id of EXPECTED_ORDER) {
      expect(isFlowerId(id)).toBe(true);
      expect(getFlowerDefinition(id)).toBe(FLOWER_REGISTRY[id]);
    }

    for (const bad of ['', 'unknown', 'SUNFLOWER', 'toString', 'constructor', '__proto__']) {
      expect(isFlowerId(bad)).toBe(false);
      expect(getFlowerDefinition(bad)).toBe(sunflowerDefinition);
    }
  });

  it('exposes clean English metadata, expected default tokens, and procedural codeLines', () => {
    expect(lilyDefinition.id).toBe('lily');
    expect(lilyDefinition.name).toBe('Lily');
    expect(bouquetDefinition.id).toBe('bouquet');
    expect(bouquetDefinition.name).toBe('Bouquet');

    for (const flower of LIST_FLOWERS) {
      expect(flower.subtitle.trim().length).toBeGreaterThan(10);
      expect(flower.subtitle).not.toContain('\u2014');
      for (const word of BANNED_BUZZWORDS) {
        expect(flower.subtitle.toLowerCase()).not.toContain(word);
      }

      expect(flower.codeLines.length).toBeGreaterThanOrEqual(10);
      for (const line of flower.codeLines) {
        expect(line.trim().length).toBeGreaterThan(0);
        expect(line).not.toContain('\u2014');
      }

      for (const key of ALL_TOKEN_KEYS) {
        expect(flower.defaultTokens[key].length).toBeGreaterThan(0);
      }
    }

    expect(lilyDefinition.defaultTokens).toEqual({
      center: ['nectar', 'stamen', 'core'],
      petal: ['lily', 'grace', 'bloom', 'petal', 'light'],
      stem: ['stem', 'grow', 'grace'],
      leaf: ['leaf', 'green', 'blade'],
      wrap: ['paper'],
      butterfly: ['fly'],
    });
    expect(bouquetDefinition.defaultTokens).toEqual({
      center: ['seed', 'bud', 'heart'],
      petal: ['rose', 'sunflower', 'lily', 'bloom', 'petal'],
      stem: ['stem', 'bouquet'],
      leaf: ['leaf', 'garden'],
      wrap: ['paper', 'ribbon', 'wrap'],
      butterfly: ['morpho', 'fly', 'wing'],
    });
  });

  it('returns empty output for non-positive or non-finite budgets and handles tiny budgets', () => {
    const tinyBudgets = [1, 2, 3, 4, 8, 12, 18, 25, 29, 100];
    for (const flower of LIST_FLOWERS) {
      const palette = resolvePalette(flower.id);
      expect(flower.generatePoints(0, palette)).toEqual([]);
      expect(flower.generatePoints(-40, palette)).toEqual([]);
      expect(flower.generatePoints(Number.NaN, palette)).toEqual([]);

      for (const budget of tinyBudgets) {
        const points = flower.generatePoints(budget, palette);
        expect(points.length).toBeGreaterThan(0);
        expect(points.length).toBeLessThanOrEqual(budget);
        const violations: string[] = [];
        for (let i = 0; i < points.length; i++) {
          const v = collectSpecViolation(points[i], i);
          if (v) violations.push(v);
        }
        expect(violations).toEqual([]);
      }
    }
  });

  it.each(LIST_FLOWERS.map((flower) => [flower.id, flower] as const))(
    '%s satisfies geometry invariants across budgets 3000, 6000, 14000',
    (id, flower) => {
      const palette = resolvePalette(id);

      for (const budget of TEST_BUDGETS) {
        const points = flower.generatePoints(budget, palette);
        expect(points.length).toBeGreaterThan(0);
        expect(points.length).toBeLessThanOrEqual(budget);

        const partCounts = new Map<BotanicalPart, number>();
        const violations: string[] = [];

        for (let i = 0; i < points.length; i++) {
          const spec = points[i];
          const v = collectSpecViolation(spec, i);
          if (v && violations.length < 5) {
            violations.push(v);
          }
          partCounts.set(spec.part, (partCounts.get(spec.part) ?? 0) + 1);
        }

        expect(violations).toEqual([]);
        expect(partCounts.get('center') ?? 0).toBeGreaterThan(0);
        expect(partCounts.get('petal') ?? 0).toBeGreaterThan(0);
        expect(partCounts.get('stem') ?? 0).toBeGreaterThan(0);
        expect(partCounts.get('leaf') ?? 0).toBeGreaterThan(0);

        if (id === 'bouquet') {
          expect(partCounts.get('wrap') ?? 0).toBeGreaterThan(0);
          expect(partCounts.get('butterfly') ?? 0).toBeGreaterThan(0);
        }
      }
    },
  );

  it('produces deterministic output on repeated calls across all five species', () => {
    for (const flower of LIST_FLOWERS) {
      const palette = resolvePalette(flower.id);
      const a = flower.generatePoints(3000, palette);
      const b = flower.generatePoints(3000, palette);

      expect(a.length).toBe(b.length);
      expect(a[0]).toEqual(b[0]);
      expect(a[Math.floor(a.length / 2)]).toEqual(b[Math.floor(b.length / 2)]);
      expect(a[a.length - 1]).toEqual(b[b.length - 1]);
    }
  });

  it('builds a star-trumpet Lily silhouette with recurved petals and central stamens', () => {
    const pearl = lilyDefinition.generatePoints(3000, resolvePalette('lily', 'soft-pearl'));
    const stargazer = lilyDefinition.generatePoints(
      3000,
      resolvePalette('lily', 'stargazer-pink'),
    );

    const petals = pearl.filter((spec) => spec.part === 'petal');
    const centers = pearl.filter((spec) => spec.part === 'center');
    const maxPetalRadius = Math.max(
      ...petals.map((spec) => Math.hypot(spec.targetPos[0], spec.targetPos[2])),
    );
    const centerAvgX =
      centers.reduce((sum, spec) => sum + spec.targetPos[0], 0) / centers.length;
    const centerAvgZ =
      centers.reduce((sum, spec) => sum + spec.targetPos[2], 0) / centers.length;
    const maxCenterSpread = Math.max(
      ...centers.map((spec) =>
        Math.hypot(spec.targetPos[0] - centerAvgX, spec.targetPos[2] - centerAvgZ),
      ),
    );
    expect(maxPetalRadius).toBeGreaterThan(0.95);
    expect(maxCenterSpread).toBeLessThan(0.42);
    expect(petals[0].color).not.toEqual(
      stargazer.find((spec) => spec.part === 'petal')?.color,
    );
  });

  it('builds a wrapped Bouquet with lower paper cone, hovering butterfly, and palette fallbacks', () => {
    const warm = bouquetDefinition.generatePoints(
      3000,
      resolvePalette('bouquet', 'warm-garden'),
    );
    const wrapSpecs = warm.filter((spec) => spec.part === 'wrap');
    const stemSpecs = warm.filter((spec) => spec.part === 'stem');
    const butterflySpecs = warm.filter((spec) => spec.part === 'butterfly');

    const minWrapY = Math.min(...wrapSpecs.map((spec) => spec.targetPos[1]));
    const maxWrapY = Math.max(...wrapSpecs.map((spec) => spec.targetPos[1]));
    expect(minWrapY).toBeGreaterThanOrEqual(-2.3);
    expect(minWrapY).toBeLessThan(-1.8);
    expect(maxWrapY).toBeLessThanOrEqual(0.3);
    expect(maxWrapY).toBeGreaterThan(0.0);

    // Bundled stems must protrude clearly below the paper cone and rise above the collar to support the blooms.
    const minStemY = Math.min(...stemSpecs.map((spec) => spec.targetPos[1]));
    const maxStemY = Math.max(...stemSpecs.map((spec) => spec.targetPos[1]));
    expect(stemSpecs.length).toBeGreaterThanOrEqual(300);
    expect(minStemY).toBeLessThan(minWrapY - 0.35);
    expect(maxStemY).toBeGreaterThan(maxWrapY + 0.25);

    // Mini-blooms carry per-bloom pivot/axis/style metadata so roses & lily physically bloom (mekar) while sunflowers radiate.
    const petalSpecs = warm.filter((spec) => spec.part === 'petal');
    const bloomStyles = new Set(petalSpecs.map((spec) => spec.bloomStyle));
    expect(bloomStyles.has('fold')).toBe(true);
    expect(bloomStyles.has('enclosed')).toBe(true);
    expect(bloomStyles.has('radial')).toBe(true);
    for (const spec of petalSpecs) {
      expect(spec.bloomPivot).toBeDefined();
      expect(spec.bloomAxis).toBeDefined();
      expect(spec.bloomScale).toBeGreaterThan(0);
      const ax = spec.bloomAxis!;
      expect(Math.hypot(ax[0], ax[1], ax[2])).toBeCloseTo(1, 3);
    }

    // Bouquet text quads use boosted density scaling so the 5-flower wrap reads richly populated.
    const avgWrapScale =
      wrapSpecs.reduce((sum, spec) => sum + spec.scale, 0) / wrapSpecs.length;
    const avgPetalScale =
      petalSpecs.reduce((sum, spec) => sum + spec.scale, 0) / petalSpecs.length;
    expect(avgWrapScale).toBeGreaterThanOrEqual(1.05);
    expect(avgPetalScale).toBeGreaterThanOrEqual(1.0);

    for (const spec of butterflySpecs) {
      expect(spec.targetPos[0]).toBeLessThan(0);
      expect(spec.targetPos[1]).toBeGreaterThan(0.4);
      expect(spec.bloomDelay).toBeGreaterThanOrEqual(0.85);
      expect(spec.bloomDelay).toBeLessThanOrEqual(0.98);
      expect(spec.swayWeight).toBeGreaterThanOrEqual(0.9);
      expect(spec.swayWeight).toBeLessThanOrEqual(1.0);
      expect(spec.bloomPivot).toBeDefined();
      expect(spec.bloomAxis).toBeDefined();
      expect(spec.bloomScale).toBeGreaterThan(0);
      const bx = spec.bloomAxis!;
      expect(Math.hypot(bx[0], bx[1], bx[2])).toBeCloseTo(1, 3);
    }

    const basePalette = resolvePalette('bouquet', 'warm-garden');
    const paletteWithoutExtras = {
      id: 'no-extras',
      label: 'No Extras',
      center: basePalette.center,
      petalInner: basePalette.petalInner,
      petalOuter: basePalette.petalOuter,
      stem: basePalette.stem,
      leaf: basePalette.leaf,
    };
    const fallbackPoints = bouquetDefinition.generatePoints(3000, paletteWithoutExtras);
    expect(fallbackPoints.some((spec) => spec.part === 'wrap')).toBe(true);
    expect(fallbackPoints.some((spec) => spec.part === 'butterfly')).toBe(true);
  });

  it.each([
    ['rose', roseDefinition, 'fold'],
    ['lily', lilyDefinition, 'enclosed'],
    ['tulip', tulipDefinition, 'fold'],
  ] as const)(
    'generates branching 3-bloom and 5-bloom arrangements for %s with valid bounds, pivots, and larger trio scale',
    (id, flower, expectedStyle) => {
      const palette = resolvePalette(id);
      const avgScaleByCount: Record<3 | 5, number> = { 3: 0, 5: 0 };

      for (const bloomCount of [3, 5] as const) {
        for (const budget of TEST_BUDGETS) {
          const points = flower.generatePoints(budget, palette, bloomCount);
          expect(points.length).toBeGreaterThan(0);
          expect(points.length).toBeLessThanOrEqual(budget);

          const violations: string[] = [];
          const pivotKeys = new Set<string>();
          let petalScaleSum = 0;
          let petalScaleCount = 0;
          let stemCount = 0;
          let leafCount = 0;
          let centerCount = 0;

          for (let i = 0; i < points.length; i++) {
            const spec = points[i];
            const v = collectSpecViolation(spec, i);
            if (v && violations.length < 5) {
              violations.push(v);
            }
            if (spec.part === 'stem') stemCount += 1;
            if (spec.part === 'leaf') leafCount += 1;
            if (spec.part === 'center') centerCount += 1;
            if (spec.part === 'petal' || spec.part === 'center') {
              if (!spec.bloomPivot || !spec.bloomAxis || !(spec.bloomScale && spec.bloomScale > 0)) {
                if (violations.length < 5) {
                  violations.push(`index ${i}: missing bloom pivot/axis/scale`);
                }
                continue;
              }
              if (spec.bloomStyle !== expectedStyle) {
                if (violations.length < 5) {
                  violations.push(`index ${i}: unexpected bloomStyle ${String(spec.bloomStyle)}`);
                }
              }
              const ax = spec.bloomAxis;
              const axLen = Math.hypot(ax[0], ax[1], ax[2]);
              if (Math.abs(axLen - 1) > 0.005) {
                if (violations.length < 5) {
                  violations.push(`index ${i}: non-unit bloomAxis length ${axLen}`);
                }
              }
              const pv = spec.bloomPivot;
              pivotKeys.add(`${pv[0].toFixed(2)},${pv[1].toFixed(2)},${pv[2].toFixed(2)}`);
              if (spec.part === 'petal') {
                petalScaleSum += spec.bloomScale;
                petalScaleCount += 1;
              }
            }
          }

          expect(violations).toEqual([]);
          expect(stemCount).toBeGreaterThan(0);
          expect(leafCount).toBeGreaterThan(0);
          expect(centerCount).toBeGreaterThan(0);
          expect(pivotKeys.size).toBe(bloomCount);

          if (budget === 3000) {
            avgScaleByCount[bloomCount] = petalScaleSum / Math.max(1, petalScaleCount);
          }
        }
      }

      // 3-bloom arrangement must render noticeably larger blooms than 5-bloom spray
      expect(avgScaleByCount[3]).toBeGreaterThan(avgScaleByCount[5] + 0.08);
    },
  );
});
