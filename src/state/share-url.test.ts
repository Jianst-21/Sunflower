import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHARE_STATE,
  MAX_MESSAGE_LENGTH,
  MAX_SENDER_LENGTH,
  MAX_TITLE_LENGTH,
  buildShareUrl,
  decodeShareUrl,
  encodeSharePayload,
  hasGreetingText,
  normalizeShareState,
  type SharePayloadV1,
} from './share-url';

function encodeRawBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('share-url state serialization and validation', () => {
  it('returns studio default state when d query parameter is absent', () => {
    for (const search of ['', '?', '?ref=home']) {
      const result = decodeShareUrl(search);
      expect(result).toEqual({
        mode: 'studio',
        ok: true,
        state: DEFAULT_SHARE_STATE,
      });
      expect(result.state.showCode).toBe(false);
      expect(result.state.petalFont).toBe('serif');
      expect(result.state.flower).toBe('sunflower');
      expect(result.state.palette).toBe('classic-gold');
      expect(result.state.wordPack).toBe('botanical');
    }
  });

  it('round-trips full UTF-8 payload across buildShareUrl and decodeShareUrl', () => {
    const payload: SharePayloadV1 = {
      v: 1,
      flower: 'bouquet',
      palette: 'rose-sky',
      wordPack: 'custom',
      petalFont: 'mono',
      title: 'Café 🌸 Spring',
      message: '愛してる • أحبك • Wilujeng énjing ti Bandung!',
      sender: 'Sari & Raka',
      petalWords: ['Café 🌸', '愛してる', 'أحبك', 'Wilujeng', 'sunlit'],
      showCode: true,
    };

    const urlString = buildShareUrl('https://sunflower.example/garden?view=1', payload);
    const parsed = new URL(urlString);
    expect(parsed.searchParams.get('view')).toBe('1');
    expect(parsed.searchParams.get('d')).toBeTruthy();

    const decoded = decodeShareUrl(parsed.search);
    expect(decoded.mode).toBe('viewer');
    expect(decoded.ok).toBe(true);
    expect(decoded.error).toBeUndefined();
    expect(decoded.state).toEqual(payload);
  });

  it('truncates title, message, sender, and custom petal words to configured limits', () => {
    const longTitle = `  ${'A'.repeat(MAX_TITLE_LENGTH + 20)}  `;
    const longMessage = `  ${'B'.repeat(MAX_MESSAGE_LENGTH + 35)}  `;
    const longSender = `  ${'C'.repeat(MAX_SENDER_LENGTH + 15)}  `;
    const normalized = normalizeShareState({
      flower: 'rose',
      palette: 'deep-crimson',
      wordPack: 'custom',
      petalFont: 'serif',
      title: longTitle,
      message: longMessage,
      sender: longSender,
      petalWords: [
        '  one  ',
        '   ',
        'two',
        'three',
        'four',
        'x'.repeat(30),
        'sixth-should-be-dropped',
      ],
      showCode: false,
    });

    expect(normalized.title).toHaveLength(MAX_TITLE_LENGTH);
    expect(normalized.message).toHaveLength(MAX_MESSAGE_LENGTH);
    expect(normalized.sender).toHaveLength(MAX_SENDER_LENGTH);
    expect(normalized.petalWords).toEqual([
      'one',
      'two',
      'three',
      'four',
      'x'.repeat(24),
    ]);
  });

  it('strips empty optional text fields and ignores petalWords unless wordPack is custom', () => {
    const normalized = normalizeShareState({
      flower: 'lily',
      wordPack: 'botanical',
      title: '   ',
      message: '',
      sender: '\n\t',
      petalWords: ['ignored-word'],
    });

    expect(normalized.title).toBeUndefined();
    expect(normalized.message).toBeUndefined();
    expect(normalized.sender).toBeUndefined();
    expect(normalized.petalWords).toBeUndefined();
    expect('title' in normalized).toBe(false);
    expect('petalWords' in normalized).toBe(false);
  });

  it('recovers cleanly on malformed, corrupt, or unknown-flower URLs without throwing', () => {
    const malformedCases = [
      '?d=',
      '?d=%%%bad%%%',
      '?d=e30',
      `?d=${encodeRawBase64Url('{not valid json')}`,
      `?d=${encodeRawBase64Url('[]')}`,
      `?d=${encodeRawBase64Url(JSON.stringify({ v: 2, flower: 'sunflower' }))}`,
      `?d=${encodeRawBase64Url(JSON.stringify({ v: 1, flower: 'cactus' }))}`,
    ];

    for (const search of malformedCases) {
      const result = decodeShareUrl(search);
      expect(result.mode).toBe('studio');
      expect(result.ok).toBe(false);
      expect(typeof result.error).toBe('string');
      expect(result.error && result.error.length > 0).toBe(true);
      expect(result.state).toEqual(DEFAULT_SHARE_STATE);
    }
  });

  it('normalizes unknown optional fields when v and flower are valid', () => {
    const encoded = encodeRawBase64Url(
      JSON.stringify({
        v: 1,
        flower: 'tulip',
        palette: 'nonexistent-palette',
        wordPack: 'unknown-pack',
        petalFont: 'comic-sans',
        showCode: 'yes',
      }),
    );

    const decoded = decodeShareUrl(`?d=${encoded}`);
    expect(decoded.mode).toBe('viewer');
    expect(decoded.ok).toBe(true);
    expect(decoded.state).toEqual({
      v: 1,
      flower: 'tulip',
      palette: 'coral-spring',
      wordPack: 'botanical',
      petalFont: 'serif',
      showCode: false,
    });
  });

  it('preserves raw angle brackets and quotes for XSS payloads without HTML-escaping', () => {
    const xssTitle = '<img src=x onerror=alert(1)>';
    const xssMessage = 'a < b & "quoted" <script>alert(1)</script>';
    const encoded = encodeSharePayload({
      v: 1,
      flower: 'sunflower',
      wordPack: 'custom',
      petalFont: 'serif',
      title: xssTitle,
      message: xssMessage,
      petalWords: ['<b>bold</b>'],
      showCode: false,
    });

    const decoded = decodeShareUrl(`?d=${encoded}`);
    expect(decoded.ok).toBe(true);
    expect(decoded.mode).toBe('viewer');
    expect(decoded.state.title).toBe(xssTitle);
    expect(decoded.state.message).toBe(xssMessage);
    expect(decoded.state.petalWords).toEqual(['<b>bold</b>']);
  });

  it('detects whether greeting text has any non-whitespace content', () => {
    expect(hasGreetingText({})).toBe(false);
    expect(hasGreetingText({ title: '   ', message: '\n', sender: '' })).toBe(false);
    expect(hasGreetingText({ title: 'For You' })).toBe(true);
    expect(hasGreetingText({ message: 'Happy Birthday' })).toBe(true);
    expect(hasGreetingText({ sender: 'Mina' })).toBe(true);
  });

  it('round-trips bloomCount 3 and 5 for rose, lily, and tulip while omitting 1 and unsupported species', () => {
    for (const flower of ['rose', 'lily', 'tulip'] as const) {
      for (const bloomCount of [3, 5] as const) {
        const url = buildShareUrl('https://sunflower.example/', {
          ...DEFAULT_SHARE_STATE,
          flower,
          bloomCount,
        });
        const decoded = decodeShareUrl(new URL(url).search);
        expect(decoded.ok).toBe(true);
        expect(decoded.mode).toBe('viewer');
        expect(decoded.state.flower).toBe(flower);
        expect(decoded.state.bloomCount).toBe(bloomCount);
      }
    }

    // Default single bloom omits bloomCount to keep links compact
    const singleNormalized = normalizeShareState({ flower: 'rose', bloomCount: 1 });
    expect('bloomCount' in singleNormalized).toBe(false);

    // Sunflower and Bouquet always normalize back to single (omitted)
    const sunflowerMulti = normalizeShareState({ flower: 'sunflower', bloomCount: 5 });
    expect('bloomCount' in sunflowerMulti).toBe(false);
    const bouquetMulti = normalizeShareState({ flower: 'bouquet', bloomCount: 3 });
    expect('bloomCount' in bouquetMulti).toBe(false);

    // Invalid bloom counts degrade safely
    const invalidCount = normalizeShareState({
      flower: 'lily',
      bloomCount: 7 as unknown as 3,
    });
    expect('bloomCount' in invalidCount).toBe(false);
  });
});
