import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportFlowerSnapshot, isInAppBrowser } from './snapshot';

interface MockSnapshotContextState {
  fillRectCalls: Array<{ x: number; y: number; w: number; h: number }>;
  drawImageCalls: number;
  fillTextCalls: Array<{ text: string; x: number; y: number }>;
  fillStyles: string[];
}

function createMockSnapshotContext() {
  const state: MockSnapshotContextState = {
    fillRectCalls: [],
    drawImageCalls: 0,
    fillTextCalls: [],
    fillStyles: [],
  };

  let currentFillStyle = '#000000';
  let currentFont = '24px serif';

  const gradient = {
    addColorStop: vi.fn(),
  };

  const ctx = {
    get fillStyle() {
      return currentFillStyle;
    },
    set fillStyle(value: string) {
      currentFillStyle = value;
      state.fillStyles.push(String(value));
    },
    get font() {
      return currentFont;
    },
    set font(value: string) {
      currentFont = value;
    },
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      state.fillRectCalls.push({ x, y, w, h });
    }),
    drawImage: vi.fn(() => {
      state.drawImageCalls += 1;
    }),
    createLinearGradient: vi.fn(() => gradient),
    measureText: vi.fn((text: string) => {
      const match = /(\d+(?:\.\d+)?)px/.exec(currentFont);
      const px = match ? Number(match[1]) : 24;
      return { width: text.length * px * 0.56 };
    }),
    fillText: vi.fn((text: string, x: number, y: number) => {
      state.fillTextCalls.push({ text, x, y });
    }),
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, state };
}

class MockImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  width = 800;
  height = 600;
  private currentSrc = '';

  get src(): string {
    return this.currentSrc;
  }

  set src(value: string) {
    this.currentSrc = value;
    queueMicrotask(() => {
      this.onload?.();
    });
  }
}

describe('engine/snapshot', () => {
  let mockCtxState: MockSnapshotContextState;

  beforeEach(() => {
    const bundle = createMockSnapshotContext();
    mockCtxState = bundle.state;

    vi.stubGlobal('Image', MockImage);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(bundle.ctx);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,composited',
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('isInAppBrowser', () => {
    it.each([
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Instagram 301.0',
      'Mozilla/5.0 (Linux; Android 13) FBAN/FBIOS;FBAV/420.0',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) WhatsApp/2.23.20',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Line/13.18.0',
      'Mozilla/5.0 (Linux; Android 13) TikTok/31.2.0',
      'Mozilla/5.0 (Linux; Android 13) BytedanceWebview/d8a21c6',
      'Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TD1A; wv) AppleWebKit/537.36',
    ])('returns true for in-app WebView user agent: %s', (ua) => {
      expect(isInAppBrowser(ua)).toBe(true);
    });

    it.each([
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
    ])('returns false for standard browser user agent: %s', (ua) => {
      expect(isInAppBrowser(ua)).toBe(false);
    });
  });

  describe('exportFlowerSnapshot', () => {
    it('returns downloadTriggered: false without calling download trigger in in-app browsers', async () => {
      const triggerDownload = vi.fn(() => true);
      const result = await exportFlowerSnapshot(
        'data:image/png;base64,flower',
        { title: 'For Maya' },
        {
          flowerName: 'Rose',
          userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Instagram 301.0',
          triggerDownload,
        },
      );

      expect(triggerDownload).not.toHaveBeenCalled();
      expect(result.downloadTriggered).toBe(false);
      expect(result.dataUrl).toBe('data:image/png;base64,composited');
      expect(result.filename).toBe('sunflower-rose.png');
    });

    it('triggers download and returns downloadTriggered: true on standard desktop browser', async () => {
      const triggerDownload = vi.fn(() => true);
      const result = await exportFlowerSnapshot(
        'data:image/png;base64,flower',
        {},
        {
          flowerName: 'Sunflower',
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
          triggerDownload,
        },
      );

      expect(triggerDownload).toHaveBeenCalledWith(
        'data:image/png;base64,composited',
        'sunflower-bloom.png',
      );
      expect(result.downloadTriggered).toBe(true);
      expect(result.filename).toBe('sunflower-bloom.png');
    });

    it('degrades cleanly when download trigger returns false or throws', async () => {
      const blocked = await exportFlowerSnapshot(
        'data:image/png;base64,flower',
        {},
        {
          userAgent: 'Mozilla/5.0 Chrome/131.0.0.0',
          triggerDownload: () => false,
        },
      );
      expect(blocked.downloadTriggered).toBe(false);
      expect(blocked.dataUrl).toBe('data:image/png;base64,composited');

      const thrown = await exportFlowerSnapshot(
        'data:image/png;base64,flower',
        {},
        {
          userAgent: 'Mozilla/5.0 Chrome/131.0.0.0',
          triggerDownload: () => {
            throw new Error('blocked');
          },
        },
      );
      expect(thrown.downloadTriggered).toBe(false);
      expect(thrown.dataUrl).toBe('data:image/png;base64,composited');
    });

    it('skips quote text drawing when all quote fields are empty or whitespace-only', async () => {
      await exportFlowerSnapshot(
        'data:image/png;base64,flower',
        { title: '   ', message: '\n\t', sender: '' },
        {
          userAgent: 'Mozilla/5.0 Chrome/131.0.0.0',
          triggerDownload: () => true,
        },
      );

      expect(mockCtxState.drawImageCalls).toBe(1);
      expect(mockCtxState.fillRectCalls).toHaveLength(1);
      expect(mockCtxState.fillTextCalls).toHaveLength(0);
    });

    it('wraps long quote messages cleanly and renders editorial serif text without em dashes', async () => {
      const longMessage =
        'Wishing you steady sunlight, quiet mornings, and warm conversations through every season of the year ahead.';

      await exportFlowerSnapshot(
        'data:image/png;base64,flower',
        {
          title: 'Warm wishes',
          message: longMessage,
          sender: 'From Alex',
        },
        {
          userAgent: 'Mozilla/5.0 Chrome/131.0.0.0',
          triggerDownload: () => true,
        },
      );

      expect(mockCtxState.drawImageCalls).toBe(1);
      expect(mockCtxState.fillTextCalls.length).toBeGreaterThanOrEqual(4);
      const renderedText = mockCtxState.fillTextCalls.map((call) => call.text).join(' ');
      expect(renderedText).toContain('Warm wishes');
      expect(renderedText).toContain('From Alex');
      expect(renderedText).toContain('season');
      expect(renderedText).not.toContain('\u2014');
    });

    it('caps quote height and scrim on a compact 320x240 canvas with a long multi-line message', async () => {
      class CompactMockImage extends MockImage {
        override width = 320;
        override height = 240;
      }
      vi.stubGlobal('Image', CompactMockImage);

      const message20Lines = Array.from(
        { length: 20 },
        (_, idx) => `Line ${idx + 1} bright bloom`,
      ).join('\n');
      const paddedMessage = `${message20Lines} ${'sunlight '.repeat(10)}`.slice(0, 280);

      await exportFlowerSnapshot(
        'data:image/png;base64,flower',
        {
          title: 'A Very Long Title That Should Wrap Across Two Lines Comfortably',
          message: paddedMessage,
          sender: 'From Someone Who Truly Cares About You Every Single Day',
        },
        {
          userAgent: 'Mozilla/5.0 Chrome/131.0.0.0',
          triggerDownload: () => true,
        },
      );

      expect(mockCtxState.fillTextCalls.length).toBeGreaterThan(0);
      for (const call of mockCtxState.fillTextCalls) {
        expect(call.y).toBeGreaterThanOrEqual(240 * 0.45);
        expect(call.y).toBeLessThan(240);
      }

      // First fillRect is the backdrop; second fillRect is the bottom gradient scrim.
      expect(mockCtxState.fillRectCalls.length).toBeGreaterThanOrEqual(2);
      const scrimRect = mockCtxState.fillRectCalls[1];
      expect(scrimRect.y).toBeGreaterThanOrEqual(240 * 0.5);
      expect(scrimRect.y + scrimRect.h).toBe(240);

      const renderedLines = mockCtxState.fillTextCalls.map((call) => call.text);
      expect(renderedLines.some((line) => line.endsWith('...'))).toBe(true);
    });
  });
});
