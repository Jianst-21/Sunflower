import { describe, expect, it } from 'vitest';
import type { BotanicalPart, FlowerDefinition, FlowerId } from './types';
import {
  MAX_CUSTOM_WORDS,
  MAX_CUSTOM_WORD_LENGTH,
  MULTILINGUAL_LOVE_WORDS,
  WARM_WISHES_WORDS,
  WORD_PACKS,
  resolvePartWords,
  sanitizeCustomWords,
} from './word-packs';
import { getPalettesForFlower, resolvePalette } from './palettes';

const MOCK_FLOWER: FlowerDefinition = {
  id: 'sunflower',
  name: 'Sunflower',
  subtitle: 'Golden-angle spiral bloom',
  defaultTokens: {
    center: ['seed', 'core'],
    petal: ['sun', 'gold', 'light'],
    stem: ['stem', 'grow'],
    leaf: ['leaf', 'green'],
    wrap: ['paper'],
    butterfly: ['morpho', 'fly'],
  },
  codeLines: ['const angle = i * GOLDEN_ANGLE;'],
  generatePoints: () => [],
};

const ALL_FLOWER_IDS: readonly FlowerId[] = [
  'sunflower',
  'rose',
  'lily',
  'tulip',
  'bouquet',
];

function expectValidRgbTuple(rgb: readonly [number, number, number] | undefined): void {
  expect(rgb).toBeDefined();
  expect(rgb).toHaveLength(3);
  for (const channel of rgb!) {
    expect(Number.isFinite(channel)).toBe(true);
    expect(Number.isInteger(channel)).toBe(true);
    expect(channel).toBeGreaterThanOrEqual(0);
    expect(channel).toBeLessThanOrEqual(255);
  }
}

describe('flowers/word-packs', () => {
  it('exposes >= 35 distinct non-empty phrases in MULTILINGUAL_LOVE_WORDS', () => {
    expect(MULTILINGUAL_LOVE_WORDS.length).toBeGreaterThanOrEqual(35);
    const seen = new Set<string>();
    for (const phrase of MULTILINGUAL_LOVE_WORDS) {
      expect(phrase.trim()).toBe(phrase);
      expect(phrase.length).toBeGreaterThan(0);
      expect(seen.has(phrase)).toBe(false);
      seen.add(phrase);
    }
  });

  it('exposes >= 12 distinct non-empty phrases in WARM_WISHES_WORDS', () => {
    expect(WARM_WISHES_WORDS.length).toBeGreaterThanOrEqual(12);
    const seen = new Set<string>();
    for (const phrase of WARM_WISHES_WORDS) {
      expect(phrase.trim()).toBe(phrase);
      expect(phrase.length).toBeGreaterThan(0);
      expect(seen.has(phrase)).toBe(false);
      seen.add(phrase);
    }
  });

  it('defines WORD_PACKS metadata with exact labels and clean English descriptions', () => {
    expect(WORD_PACKS.map((p) => [p.id, p.label])).toEqual([
      ['botanical', 'Botanical Default'],
      ['multilingual-love', 'Multilingual Love'],
      ['warm-wishes', 'Warm Wishes'],
      ['custom', 'Custom Words'],
    ]);

    for (const pack of WORD_PACKS) {
      expect(pack.description.trim().length).toBeGreaterThan(0);
      expect(pack.description).not.toContain('\u2014');
    }
  });

  describe('sanitizeCustomWords', () => {
    it('returns an empty array for undefined or blank inputs', () => {
      expect(sanitizeCustomWords()).toEqual([]);
      expect(sanitizeCustomWords([])).toEqual([]);
      expect(sanitizeCustomWords(['', '   ', '\t\n'])).toEqual([]);
    });

    it('trims whitespace, drops blanks, caps length at 24 chars, and caps count at 5', () => {
      expect(MAX_CUSTOM_WORDS).toBe(5);
      expect(MAX_CUSTOM_WORD_LENGTH).toBe(24);

      const result = sanitizeCustomWords([
        '  ',
        '  starlight  ',
        '12345678901234567890123 extra',
        '',
        'warmth',
        'kindness',
        'morning dew',
        'sixth word ignored',
      ]);

      expect(result).toEqual([
        'starlight',
        '12345678901234567890123',
        'warmth',
        'kindness',
        'morning dew',
      ]);
      expect(result).toHaveLength(5);
      for (const word of result) {
        expect(word.length).toBeLessThanOrEqual(24);
        expect(word.trim()).toBe(word);
      }
    });

    it('preserves Unicode phrases up to 24 characters', () => {
      expect(sanitizeCustomWords(['  사랑해  ', '  أحبك  '])).toEqual(['사랑해', 'أحبك']);
    });
  });

  describe('resolvePartWords', () => {
    it('returns flower default tokens for botanical pack and falls back on empty parts', () => {
      expect(resolvePartWords(MOCK_FLOWER, 'petal', 'botanical')).toEqual(['sun', 'gold', 'light']);
      expect(resolvePartWords(MOCK_FLOWER, 'center', 'botanical')).toEqual(['seed', 'core']);
      expect(resolvePartWords(MOCK_FLOWER, 'wrap', 'botanical')).toEqual(['paper']);

      const emptyWrapFlower: FlowerDefinition = {
        ...MOCK_FLOWER,
        defaultTokens: { ...MOCK_FLOWER.defaultTokens, wrap: [] },
      };
      expect(resolvePartWords(emptyWrapFlower, 'wrap', 'botanical')).toEqual(['bloom']);
    });

    it('uses MULTILINGUAL_LOVE_WORDS for petal, stem, and leaf while preserving center, wrap, and butterfly', () => {
      for (const part of ['petal', 'stem', 'leaf'] as const) {
        expect(resolvePartWords(MOCK_FLOWER, part, 'multilingual-love')).toEqual([
          ...MULTILINGUAL_LOVE_WORDS,
        ]);
      }
      expect(resolvePartWords(MOCK_FLOWER, 'center', 'multilingual-love')).toEqual(['seed', 'core']);
      expect(resolvePartWords(MOCK_FLOWER, 'wrap', 'multilingual-love')).toEqual(['paper']);
      expect(resolvePartWords(MOCK_FLOWER, 'butterfly', 'multilingual-love')).toEqual([
        'morpho',
        'fly',
      ]);

      const emptyCenterFlower: FlowerDefinition = {
        ...MOCK_FLOWER,
        defaultTokens: { ...MOCK_FLOWER.defaultTokens, center: [] },
      };
      expect(resolvePartWords(emptyCenterFlower, 'center', 'multilingual-love')).toEqual([
        ...MULTILINGUAL_LOVE_WORDS,
      ]);
    });

    it('uses WARM_WISHES_WORDS for petal and flower defaults for non-petal parts', () => {
      expect(resolvePartWords(MOCK_FLOWER, 'petal', 'warm-wishes')).toEqual([
        ...WARM_WISHES_WORDS,
      ]);
      const nonPetalParts: BotanicalPart[] = ['center', 'stem', 'leaf', 'wrap', 'butterfly'];
      for (const part of nonPetalParts) {
        expect(resolvePartWords(MOCK_FLOWER, part, 'warm-wishes')).toEqual(
          MOCK_FLOWER.defaultTokens[part],
        );
      }
    });

    it('uses sanitized customWords for petal and falls back to flower default petal words when empty', () => {
      expect(
        resolvePartWords(MOCK_FLOWER, 'petal', 'custom', ['  always ', '', '  bloom  ']),
      ).toEqual(['always', 'bloom']);
      expect(resolvePartWords(MOCK_FLOWER, 'stem', 'custom', ['always'])).toEqual([
        'stem',
        'grow',
      ]);

      expect(resolvePartWords(MOCK_FLOWER, 'petal', 'custom')).toEqual(['sun', 'gold', 'light']);
      expect(resolvePartWords(MOCK_FLOWER, 'petal', 'custom', ['', '   '])).toEqual([
        'sun',
        'gold',
        'light',
      ]);
    });
  });
});

describe('flowers/palettes', () => {
  it('provides expected curated palettes for every FlowerId with valid [0, 255] RGB tuples', () => {
    const expectedCatalog: Record<FlowerId, Array<[string, string]>> = {
      sunflower: [
        ['classic-gold', 'Classic Gold'],
        ['sunset-amber', 'Sunset Amber'],
        ['warm-ivory', 'Warm Ivory'],
      ],
      rose: [
        ['blush-rose', 'Blush Rose'],
        ['deep-crimson', 'Deep Crimson'],
        ['moonlight-white', 'Moonlight White'],
      ],
      lily: [
        ['soft-pearl', 'Soft Pearl'],
        ['stargazer-pink', 'Stargazer Pink'],
        ['golden-apricot', 'Golden Apricot'],
      ],
      tulip: [
        ['coral-spring', 'Coral Spring'],
        ['velvet-plum', 'Velvet Plum'],
        ['buttercream', 'Buttercream'],
      ],
      bouquet: [
        ['warm-garden', 'Warm Garden'],
        ['rose-sky', 'Rose & Sky'],
      ],
    };

    for (const flowerId of ALL_FLOWER_IDS) {
      const palettes = getPalettesForFlower(flowerId);
      expect(palettes.map((p) => [p.id, p.label])).toEqual(expectedCatalog[flowerId]);

      for (const palette of palettes) {
        expectValidRgbTuple(palette.center);
        expectValidRgbTuple(palette.petalInner);
        expectValidRgbTuple(palette.petalOuter);
        expectValidRgbTuple(palette.stem);
        expectValidRgbTuple(palette.leaf);

        if (flowerId === 'bouquet') {
          expectValidRgbTuple(palette.wrap);
          expectValidRgbTuple(palette.butterfly);
        }
      }
    }
  });

  it('resolves known palette IDs and falls back to the first palette on undefined or unknown IDs', () => {
    const sunflowerPalettes = getPalettesForFlower('sunflower');
    expect(resolvePalette('sunflower', 'sunset-amber')).toEqual(sunflowerPalettes[1]);
    expect(resolvePalette('sunflower')).toEqual(sunflowerPalettes[0]);
    expect(resolvePalette('sunflower', 'non-existent')).toEqual(sunflowerPalettes[0]);

    const bouquetPalettes = getPalettesForFlower('bouquet');
    expect(resolvePalette('bouquet', 'rose-sky')).toEqual(bouquetPalettes[1]);
    expect(resolvePalette('bouquet', 'unknown')).toEqual(bouquetPalettes[0]);
  });
});
