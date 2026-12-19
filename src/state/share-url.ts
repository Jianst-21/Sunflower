import { resolvePalette } from '../flowers/palettes';
import { isFlowerId } from '../flowers/registry';
import {
  normalizeBloomCount,
  type BloomCount,
  type FlowerId,
  type PetalFontStyle,
  type WordPackId,
} from '../flowers/types';
import { WORD_PACKS, sanitizeCustomWords } from '../flowers/word-packs';

export const MAX_TITLE_LENGTH = 60;
export const MAX_MESSAGE_LENGTH = 280;
export const MAX_SENDER_LENGTH = 40;

const INVALID_SHARE_URL_ERROR =
  'This shared flower link could not be opened because its data is incomplete or invalid.';

const VALID_WORD_PACKS = new Set<WordPackId>(WORD_PACKS.map((pack) => pack.id));
const BASE64_URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export interface SharePayloadV1 {
  v: 1;
  flower: FlowerId;
  palette?: string;
  bloomCount?: BloomCount;
  wordPack: WordPackId;
  petalFont: PetalFontStyle;
  title?: string;
  message?: string;
  sender?: string;
  petalWords?: string[];
  showCode: boolean;
}

export const DEFAULT_SHARE_STATE: SharePayloadV1 = {
  v: 1,
  flower: 'sunflower',
  palette: 'classic-gold',
  wordPack: 'botanical',
  petalFont: 'serif',
  showCode: false,
};

export interface DecodedShareResult {
  mode: 'studio' | 'viewer';
  ok: boolean;
  error?: string;
  state: SharePayloadV1;
}

function normalizeText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim().slice(0, maxLength).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeWordPack(value: unknown): WordPackId {
  if (typeof value === 'string' && VALID_WORD_PACKS.has(value as WordPackId)) {
    return value as WordPackId;
  }
  return 'botanical';
}

function normalizePetalFont(value: unknown): PetalFontStyle {
  return value === 'mono' || value === 'serif' ? value : 'serif';
}

function encodeBytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64UrlToUtf8(token: string): string | null {
  if (!BASE64_URL_PATTERN.test(token) || token.length % 4 === 1) {
    return null;
  }

  const padded = token.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(token.length / 4) * 4, '=');

  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function createInvalidShareResult(): DecodedShareResult {
  return {
    mode: 'studio',
    ok: false,
    error: INVALID_SHARE_URL_ERROR,
    state: { ...DEFAULT_SHARE_STATE },
  };
}

/**
 * Normalizes a partial share payload, preserving raw characters so React text nodes handle escaping.
 */
export function normalizeShareState(input: Partial<SharePayloadV1>): SharePayloadV1 {
  const flower: FlowerId =
    typeof input.flower === 'string' && isFlowerId(input.flower) ? input.flower : 'sunflower';
  const palette = resolvePalette(
    flower,
    typeof input.palette === 'string' ? input.palette : undefined,
  ).id;
  const bloomCount = normalizeBloomCount(flower, input.bloomCount);
  const wordPack = normalizeWordPack(input.wordPack);
  const petalFont = normalizePetalFont(input.petalFont);
  const title = normalizeText(input.title, MAX_TITLE_LENGTH);
  const message = normalizeText(input.message, MAX_MESSAGE_LENGTH);
  const sender = normalizeText(input.sender, MAX_SENDER_LENGTH);

  const rawWords = Array.isArray(input.petalWords)
    ? input.petalWords.filter((word): word is string => typeof word === 'string')
    : undefined;
  const petalWords = wordPack === 'custom' ? sanitizeCustomWords(rawWords) : [];

  const normalized: SharePayloadV1 = {
    v: 1,
    flower,
    palette,
    wordPack,
    petalFont,
    showCode: input.showCode === true,
  };

  if (bloomCount !== 1) {
    normalized.bloomCount = bloomCount;
  }

  if (title !== undefined) {
    normalized.title = title;
  }
  if (message !== undefined) {
    normalized.message = message;
  }
  if (sender !== undefined) {
    normalized.sender = sender;
  }
  if (petalWords.length > 0) {
    normalized.petalWords = petalWords;
  }

  return normalized;
}

export function encodeSharePayload(state: SharePayloadV1): string {
  const normalized = normalizeShareState(state);
  const bytes = new TextEncoder().encode(JSON.stringify(normalized));
  return encodeBytesToBase64Url(bytes);
}

export function buildShareUrl(baseUrl: string, state: SharePayloadV1): string {
  const url = new URL(baseUrl);
  url.searchParams.set('d', encodeSharePayload(state));
  return url.toString();
}

export function decodeShareUrl(search: string): DecodedShareResult {
  const params = new URLSearchParams(search);
  const raw = params.get('d');

  if (raw === null) {
    return {
      mode: 'studio',
      ok: true,
      state: { ...DEFAULT_SHARE_STATE },
    };
  }

  if (raw.length === 0) {
    return createInvalidShareResult();
  }

  const jsonText = decodeBase64UrlToUtf8(raw);
  if (jsonText === null) {
    return createInvalidShareResult();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return createInvalidShareResult();
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createInvalidShareResult();
  }

  const record = parsed as Record<string, unknown>;
  if (record.v !== 1 || typeof record.flower !== 'string' || !isFlowerId(record.flower)) {
    return createInvalidShareResult();
  }

  return {
    mode: 'viewer',
    ok: true,
    state: normalizeShareState(record as Partial<SharePayloadV1>),
  };
}

export function hasGreetingText(
  state: Pick<SharePayloadV1, 'title' | 'message' | 'sender'>,
): boolean {
  return [state.title, state.message, state.sender].some(
    (field) => typeof field === 'string' && field.trim().length > 0,
  );
}
