import { describe, expect, it } from 'vitest';
import { resolvePalette } from './palettes';
import type { BotanicalPart, FlowerDefinition, WordInstanceSpec } from './types';
import { sunflowerDefinition } from './sunflower';
import { roseDefinition } from './rose';
import { tulipDefinition } from './tulip';

const TEST_BUDGETS = [3000, 6000, 14000] as const;

const REQUIRED_PARTS: readonly BotanicalPart[] = [
  'center',
  'petal',
  'stem',
  'leaf',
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

const PART_ONE_FLOWERS: readonly FlowerDefinition[] = [
  sunflowerDefinition,
  roseDefinition,
  tulipDefinition,
];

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
    (spec.part === 'stem' || spec.part === 'leaf') &&
    (spec.bloomDelay < 0.2 || spec.bloomDelay > 0.48)
  ) {
    return `index ${index}: ${spec.part} bloomDelay ${spec.bloomDelay} out of [0.2, 0.48]`;
  }
  if (
    spec.part === 'petal' &&
    (spec.bloomDelay < 0.4 || spec.bloomDelay > 0.98)
  ) {
    return `index ${index}: petal bloomDelay ${spec.bloomDelay} out of [0.4, 0.98]`;
  }

  return null;
}

describe('flowers/part1 (sunflower, rose, tulip)', () => {
  it('exposes clean English metadata, default tokens, and procedural codeLines for each species', () => {
    expect(sunflowerDefinition.id).toBe('sunflower');
    expect(sunflowerDefinition.name).toBe('Sunflower');
    expect(roseDefinition.id).toBe('rose');
    expect(roseDefinition.name).toBe('Rose');
    expect(tulipDefinition.id).toBe('tulip');
    expect(tulipDefinition.name).toBe('Tulip');

    for (const flower of PART_ONE_FLOWERS) {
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

    expect(sunflowerDefinition.defaultTokens.center).toEqual(['seed', 'core', 'golden']);
    expect(sunflowerDefinition.defaultTokens.petal).toEqual([
      'sunflower',
      'sun',
      'petal',
      'radiance',
      'bloom',
    ]);
    expect(roseDefinition.defaultTokens.petal).toEqual([
      'rose',
      'love',
      'petal',
      'velvet',
      'bloom',
    ]);
    expect(tulipDefinition.defaultTokens.petal).toEqual([
      'tulip',
      'spring',
      'petal',
      'grace',
      'bloom',
    ]);
  });

  it('returns an empty array when budget is zero or negative and handles tiny positive budgets (< 30)', () => {
    const tinyBudgets = [1, 2, 3, 4, 8, 12, 18, 25, 29, 100];
    for (const flower of PART_ONE_FLOWERS) {
      const palette = resolvePalette(flower.id);
      expect(flower.generatePoints(0, palette)).toEqual([]);
      expect(flower.generatePoints(-50, palette)).toEqual([]);

      for (const budget of tinyBudgets) {
        const points = flower.generatePoints(budget, palette);
        expect(points.length).toBe(budget);
        const violations: string[] = [];
        for (let i = 0; i < points.length; i++) {
          const v = collectSpecViolation(points[i], i);
          if (v) violations.push(v);
        }
        expect(violations).toEqual([]);
      }
    }
  });

  it.each([
    ['sunflower', sunflowerDefinition],
    ['rose', roseDefinition],
    ['tulip', tulipDefinition],
  ] as const)(
    '%s generates valid, framed, phased geometry across budgets 3000, 6000, 14000',
    (id, flower) => {
      const palette = resolvePalette(id);

      for (const budget of TEST_BUDGETS) {
        const points = flower.generatePoints(budget, palette);
        expect(points.length).toBe(budget);

        const partCounts = new Map<BotanicalPart, number>();
        const violations: string[] = [];
        let minStemSway = 1;
        let maxPetalSway = 0;
        let startRadiusSum = 0;

        for (let i = 0; i < points.length; i++) {
          const spec = points[i];
          const violation = collectSpecViolation(spec, i);
          if (violation && violations.length < 5) {
            violations.push(violation);
          }

          startRadiusSum += Math.hypot(spec.startPos[0], spec.startPos[2]);
          partCounts.set(spec.part, (partCounts.get(spec.part) ?? 0) + 1);
          if (spec.part === 'petal' && spec.swayWeight > maxPetalSway) {
            maxPetalSway = spec.swayWeight;
          }
          if (spec.part === 'stem' && spec.swayWeight < minStemSway) {
            minStemSway = spec.swayWeight;
          }
        }

        expect(violations).toEqual([]);
        expect(startRadiusSum / points.length).toBeGreaterThanOrEqual(5.0);

        for (const part of REQUIRED_PARTS) {
          expect(partCounts.get(part) ?? 0).toBeGreaterThan(0);
        }

        expect(minStemSway).toBeLessThanOrEqual(0.05);
        expect(maxPetalSway).toBeGreaterThanOrEqual(0.85);
      }
    },
  );

  it('produces identical deterministic geometry on repeated calls and adapts colors to palette', () => {
    for (const flower of PART_ONE_FLOWERS) {
      const primaryPalette = resolvePalette(flower.id);
      const runA = flower.generatePoints(3000, primaryPalette);
      const runB = flower.generatePoints(3000, primaryPalette);

      expect(runA.length).toBe(runB.length);
      expect(runA[0]).toEqual(runB[0]);
      expect(runA[Math.floor(runA.length / 2)]).toEqual(
        runB[Math.floor(runB.length / 2)],
      );
      expect(runA[runA.length - 1]).toEqual(runB[runB.length - 1]);
    }

    const gold = sunflowerDefinition.generatePoints(
      3000,
      resolvePalette('sunflower', 'classic-gold'),
    );
    const ivory = sunflowerDefinition.generatePoints(
      3000,
      resolvePalette('sunflower', 'warm-ivory'),
    );
    const goldPetal = gold.find((p) => p.part === 'petal');
    const ivoryPetal = ivory.find((p) => p.part === 'petal');
    expect(goldPetal?.color).not.toEqual(ivoryPetal?.color);
  });

  it('creates distinct 3D botanical silhouettes across Sunflower, Rose, and Tulip', () => {
    const sf = sunflowerDefinition.generatePoints(
      3000,
      resolvePalette('sunflower'),
    );
    const rose = roseDefinition.generatePoints(3000, resolvePalette('rose'));
    const tulip = tulipDefinition.generatePoints(3000, resolvePalette('tulip'));

    const radialSpan = (items: WordInstanceSpec[]): number => {
      let maxR = 0;
      for (const item of items) {
        const r = Math.hypot(item.targetPos[0], item.targetPos[2]);
        if (r > maxR) maxR = r;
      }
      return maxR;
    };

    const sfPetalRadius = radialSpan(sf.filter((p) => p.part === 'petal'));
    const tulipPetalRadius = radialSpan(tulip.filter((p) => p.part === 'petal'));
    const sfCenterRadius = radialSpan(sf.filter((p) => p.part === 'center'));
    const roseCenterRadius = radialSpan(rose.filter((p) => p.part === 'center'));

    // Sunflower's wide ray halo reaches further radially than Tulip's upright goblet
    expect(sfPetalRadius).toBeGreaterThan(tulipPetalRadius + 0.35);
    // Sunflower's golden-angle seed disc is noticeably wider than Rose's tight bud core
    expect(sfCenterRadius).toBeGreaterThan(roseCenterRadius + 0.15);
  });
});
