import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  buildWordAtlas,
  getAtlasFontFamily,
  type UvRect,
} from './word-atlas';
import {
  BOTANICAL_FRAGMENT_SHADER,
  BOTANICAL_VERTEX_SHADER,
  createBotanicalShaderMaterial,
} from './shaders';

interface MockContextState {
  fillStyles: string[];
  fonts: string[];
  drawnWords: Array<{ text: string; x: number; y: number; maxWidth?: number }>;
  clearRectCalls: number;
  saveCalls: number;
  restoreCalls: number;
}

function createMockCanvasContext(charWidthRatio = 0.58) {
  const state: MockContextState = {
    fillStyles: [],
    fonts: [],
    drawnWords: [],
    clearRectCalls: 0,
    saveCalls: 0,
    restoreCalls: 0,
  };

  let currentFont = '16px sans-serif';
  let currentFillStyle = '#000000';

  const ctx = {
    get font() {
      return currentFont;
    },
    set font(value: string) {
      currentFont = value;
      state.fonts.push(value);
    },
    get fillStyle() {
      return currentFillStyle;
    },
    set fillStyle(value: string) {
      currentFillStyle = value;
      state.fillStyles.push(value);
    },
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    clearRect: vi.fn(() => {
      state.clearRectCalls += 1;
    }),
    save: vi.fn(() => {
      state.saveCalls += 1;
    }),
    restore: vi.fn(() => {
      state.restoreCalls += 1;
    }),
    measureText: vi.fn((text: string) => {
      const match = /(\d+(?:\.\d+)?)px/.exec(currentFont);
      const px = match ? Number(match[1]) : 16;
      return { width: text.length * px * charWidthRatio };
    }),
    fillText: vi.fn((text: string, x: number, y: number, maxWidth?: number) => {
      state.drawnWords.push({ text, x, y, maxWidth });
    }),
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, state };
}

function rectsOverlap(a: UvRect, b: UvRect): boolean {
  const separatedX = a.u + a.w <= b.u || b.u + b.w <= a.u;
  const separatedY = a.v + a.h <= b.v || b.v + b.h <= a.v;
  return !(separatedX || separatedY);
}

function assertValidNonOverlappingRects(rects: Map<string, UvRect>, expectedCount: number): void {
  expect(rects.size).toBe(expectedCount);
  const entries = Array.from(rects.entries());

  for (const [word, rect] of entries) {
    expect(Number.isFinite(rect.u), `${word} u finite`).toBe(true);
    expect(Number.isFinite(rect.v), `${word} v finite`).toBe(true);
    expect(Number.isFinite(rect.w), `${word} w finite`).toBe(true);
    expect(Number.isFinite(rect.h), `${word} h finite`).toBe(true);
    expect(rect.u, `${word} u >= 0`).toBeGreaterThanOrEqual(0);
    expect(rect.v, `${word} v >= 0`).toBeGreaterThanOrEqual(0);
    expect(rect.w, `${word} w > 0`).toBeGreaterThan(0);
    expect(rect.h, `${word} h > 0`).toBeGreaterThan(0);
    expect(rect.u + rect.w, `${word} u + w <= 1`).toBeLessThanOrEqual(1);
    expect(rect.v + rect.h, `${word} v + h <= 1`).toBeLessThanOrEqual(1);
  }

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      expect(
        rectsOverlap(entries[i][1], entries[j][1]),
        `${entries[i][0]} overlaps ${entries[j][0]}`,
      ).toBe(false);
    }
  }
}

function parseFontPx(font: string): number {
  const match = /(\d+(?:\.\d+)?)px/.exec(font);
  return match ? Number(match[1]) : 0;
}

describe('engine/word-atlas', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getAtlasFontFamily', () => {
    it('maps serif and mono styles to exact font stacks', () => {
      expect(getAtlasFontFamily('serif')).toBe('Fraunces, Georgia, serif');
      expect(getAtlasFontFamily('mono')).toBe('"IBM Plex Mono", ui-monospace, monospace');
    });
  });

  describe('buildWordAtlas', () => {
    it.each([1, 5, 40])('packs %i unique words into valid non-overlapping [0, 1] UV rects', (count) => {
      const { ctx, state } = createMockCanvasContext();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);

      const words = Array.from({ length: count }, (_, i) => `petal_${i + 1}`);
      const atlas = buildWordAtlas(words, 'serif', 1024);

      expect(atlas.size).toBe(1024);
      expect(atlas.words).toEqual(words);
      expect(atlas.fontFamily).toBe('Fraunces, Georgia, serif');
      expect(atlas.canvas.width).toBe(1024);
      expect(atlas.canvas.height).toBe(1024);
      expect(state.clearRectCalls).toBe(1);
      expect(state.drawnWords).toHaveLength(count);
      expect(state.saveCalls).toBe(count);
      expect(state.restoreCalls).toBe(count);
      expect(state.fillStyles.every((style) => style.toUpperCase() === '#FFFFFF')).toBe(true);
      assertValidNonOverlappingRects(atlas.rects, count);

      atlas.dispose();
      expect(atlas.canvas.width).toBe(0);
      expect(atlas.canvas.height).toBe(0);
    });

    it('deduplicates trimmed words preserving first-seen order', () => {
      const { ctx } = createMockCanvasContext();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);

      const atlas = buildWordAtlas(
        ['  Sun ', 'gold', 'Sun', '', '   ', 'sun', 'gold '],
        'mono',
        512,
      );

      expect(atlas.words).toEqual(['Sun', 'gold', 'sun']);
      expect(atlas.fontFamily).toBe('"IBM Plex Mono", ui-monospace, monospace');
      assertValidNonOverlappingRects(atlas.rects, 3);
      atlas.dispose();
    });

    it('falls back to bloom when input words are empty or whitespace-only', () => {
      const { ctx } = createMockCanvasContext();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);

      const emptyAtlas = buildWordAtlas([], 'serif');
      expect(emptyAtlas.words).toEqual(['bloom']);
      expect(emptyAtlas.rects.has('bloom')).toBe(true);
      assertValidNonOverlappingRects(emptyAtlas.rects, 1);
      emptyAtlas.dispose();

      const whitespaceAtlas = buildWordAtlas(['', '   ', '\n\t'], 'mono');
      expect(whitespaceAtlas.words).toEqual(['bloom']);
      expect(whitespaceAtlas.rects.has('bloom')).toBe(true);
      assertValidNonOverlappingRects(whitespaceAtlas.rects, 1);
      whitespaceAtlas.dispose();
    });

    it('scales font size down for long phrases that exceed cell width', () => {
      const { ctx, state } = createMockCanvasContext(0.65);
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);

      const atlas = buildWordAtlas(
        ['sun', 'a very long botanical phrase that must shrink'],
        'serif',
        512,
      );

      const shortFonts = state.fonts.slice(0, 1).map(parseFontPx);
      const longFonts = state.fonts.slice(1).map(parseFontPx);
      expect(longFonts.length).toBeGreaterThanOrEqual(2);
      expect(Math.min(...longFonts)).toBeLessThan(shortFonts[0]);
      assertValidNonOverlappingRects(atlas.rects, 2);
      atlas.dispose();
    });

    it('computes valid UV rects gracefully when 2D canvas context is unavailable', () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

      const atlas = buildWordAtlas(['warmth', 'light', 'petal'], 'serif', 1024);
      expect(atlas.words).toEqual(['warmth', 'light', 'petal']);
      assertValidNonOverlappingRects(atlas.rects, 3);
      atlas.dispose();
      expect(atlas.canvas.width).toBe(0);
      expect(atlas.canvas.height).toBe(0);
    });
  });
});

describe('engine/shaders', () => {
  it('declares all required per-instance attributes and uniforms in GLSL source', () => {
    const requiredAttributes = [
      'attribute vec3 aStartPos;',
      'attribute vec3 aTargetPos;',
      'attribute vec4 aOrient;',
      'attribute vec4 aUvRect;',
      'attribute vec3 aColor;',
      'attribute vec4 aMeta;',
    ];
    for (const decl of requiredAttributes) {
      expect(BOTANICAL_VERTEX_SHADER).toContain(decl);
    }

    const requiredVertexUniforms = [
      'uniform float uTime;',
      'uniform float uPhaseProgress;',
      'uniform float uReducedMotion;',
      'uniform float uQuadScale;',
    ];
    for (const decl of requiredVertexUniforms) {
      expect(BOTANICAL_VERTEX_SHADER).toContain(decl);
    }

    expect(BOTANICAL_VERTEX_SHADER).toContain('smoothstep');
    expect(BOTANICAL_FRAGMENT_SHADER).toContain('uniform sampler2D uAtlas;');
    expect(BOTANICAL_FRAGMENT_SHADER).toContain('gl_FrontFacing');
    expect(BOTANICAL_FRAGMENT_SHADER).toContain('texture2D(uAtlas,');
    expect(BOTANICAL_FRAGMENT_SHADER).toContain('discard');
  });

  it('creates a ShaderMaterial configured for standard motion', () => {
    const texture = new THREE.Texture();
    const material = createBotanicalShaderMaterial(texture, false, 1.35);

    expect(material).toBeInstanceOf(THREE.ShaderMaterial);
    expect(material.uniforms.uTime.value).toBe(0);
    expect(material.uniforms.uPhaseProgress.value).toBe(0);
    expect(material.uniforms.uReducedMotion.value).toBe(0);
    expect(material.uniforms.uQuadScale.value).toBe(1.35);
    expect(material.uniforms.uAtlas.value).toBe(texture);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.side).toBe(THREE.DoubleSide);
    expect(material.blending).toBe(THREE.NormalBlending);
    expect(material.vertexShader).toBe(BOTANICAL_VERTEX_SHADER);
    expect(material.fragmentShader).toBe(BOTANICAL_FRAGMENT_SHADER);

    material.dispose();
    texture.dispose();
  });

  it('sets uReducedMotion and uPhaseProgress to 1 when reducedMotion is enabled', () => {
    const texture = new THREE.Texture();
    const material = createBotanicalShaderMaterial(texture, true);

    expect(material.uniforms.uReducedMotion.value).toBe(1);
    expect(material.uniforms.uPhaseProgress.value).toBe(1);
    expect(material.uniforms.uQuadScale.value).toBe(1);
    expect(material.uniforms.uTime.value).toBe(0);
    expect(material.uniforms.uAtlas.value).toBe(texture);

    material.dispose();
    texture.dispose();
  });
});
