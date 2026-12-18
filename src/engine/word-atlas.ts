import type { PetalFontStyle } from '../flowers/types';

export interface UvRect {
  u: number;
  v: number;
  w: number;
  h: number;
}

export interface WordAtlasData {
  canvas: HTMLCanvasElement;
  rects: Map<string, UvRect>;
  size: number;
  words: string[];
  fontFamily: string;
  dispose: () => void;
}

const FALLBACK_WORD = 'bloom';
// Landscape cell aspect matches the base word quad so text renders without stretching.
const TARGET_WORD_ASPECT = 2.6;

export function getAtlasFontFamily(fontStyle: PetalFontStyle): string {
  return fontStyle === 'mono'
    ? '"IBM Plex Mono", ui-monospace, monospace'
    : 'Fraunces, Georgia, serif';
}

function normalizeAtlasWords(words: readonly string[]): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();

  for (const raw of words) {
    const trimmed = raw.trim();
    if (trimmed.length === 0 || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    unique.push(trimmed);
  }

  return unique.length > 0 ? unique : [FALLBACK_WORD];
}

function computeCellPadding(extent: number, ratio: number, maxPad: number): number {
  const maxSafe = Math.max(0, Math.floor((extent - 1) / 2));
  const desired = Math.max(1, Math.min(maxPad, Math.floor(extent * ratio)));
  return Math.min(maxSafe, desired);
}

export function buildWordAtlas(
  words: readonly string[],
  fontStyle: PetalFontStyle,
  atlasSize = 1024,
): WordAtlasData {
  const size =
    Number.isFinite(atlasSize) && atlasSize > 0 ? Math.floor(atlasSize) : 1024;
  const uniqueWords = normalizeAtlasWords(words);
  const fontFamily = getAtlasFontFamily(fontStyle);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
  }

  const cols = Math.max(1, Math.ceil(Math.sqrt(uniqueWords.length / TARGET_WORD_ASPECT)));
  const rows = Math.max(1, Math.ceil(uniqueWords.length / cols));
  const rects = new Map<string, UvRect>();

  for (let i = 0; i < uniqueWords.length; i++) {
    const word = uniqueWords[i];
    const col = i % cols;
    const row = Math.floor(i / cols);

    const x0 = Math.floor((col * size) / cols);
    const x1 = Math.floor(((col + 1) * size) / cols);
    const y0 = Math.floor((row * size) / rows);
    const y1 = Math.floor(((row + 1) * size) / rows);

    const cellW = Math.max(1, x1 - x0);
    const cellH = Math.max(1, y1 - y0);
    const padX = computeCellPadding(cellW, 0.05, 8);
    const padY = computeCellPadding(cellH, 0.08, 8);

    const innerX = x0 + padX;
    const innerW = Math.max(1, cellW - padX * 2);
    const availH = Math.max(1, cellH - padY * 2);
    const bandH = Math.max(1, Math.floor(Math.min(availH, innerW / TARGET_WORD_ASPECT)));
    const bandY = y0 + padY + Math.floor((availH - bandH) * 0.5);

    // CanvasTexture defaults to flipY = true, so canvas top (y = 0) maps to v = 1.
    const vBottom = 1 - (bandY + bandH) / size;
    const vTop = 1 - bandY / size;
    rects.set(word, {
      u: innerX / size,
      v: vBottom,
      w: innerW / size,
      h: vTop - vBottom,
    });

    if (!ctx) {
      continue;
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';

    let fontSize = Math.max(8, Math.floor(bandH * 0.72));
    ctx.font = `600 ${fontSize}px ${fontFamily}`;

    const maxTextWidth = innerW * 0.92;
    const measuredWidth = ctx.measureText(word).width;
    if (Number.isFinite(measuredWidth) && measuredWidth > maxTextWidth && measuredWidth > 0) {
      fontSize = Math.max(6, Math.floor(fontSize * (maxTextWidth / measuredWidth)));
      ctx.font = `600 ${fontSize}px ${fontFamily}`;
    }

    // Clamp blur strictly inside cell padding so soft glyph edges never bleed across slots.
    const safeBlur = Math.min(padX * 0.45, padY * 0.45, fontSize * 0.06, 3);
    ctx.shadowColor = 'rgba(255, 255, 255, 0.28)';
    ctx.shadowBlur = Math.max(0, safeBlur);

    ctx.fillText(word, innerX + innerW * 0.5, bandY + bandH * 0.5, innerW * 0.96);
    ctx.restore();
  }

  return {
    canvas,
    rects,
    size,
    words: uniqueWords,
    fontFamily,
    dispose: () => {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
