import type { BotanicalPart, FlowerDefinition, WordPackId } from './types';

export const MAX_CUSTOM_WORDS = 5;
export const MAX_CUSTOM_WORD_LENGTH = 24;

export const MULTILINGUAL_LOVE_WORDS: readonly string[] = [
  'I love you',
  'Aku cinta kamu',
  'Abdi bogoh ka anjeun',
  "Je t'aime",
  'Te amo',
  'Ti amo',
  'Ich liebe dich',
  '愛してる',
  '사랑해',
  '我爱你',
  'أحبك',
  'मैं तुमसे प्यार करता हूँ',
  'Eu te amo',
  'Я тебя люблю',
  'Seni seviyorum',
  "Σ' αγαπώ",
  'Jag älskar dig',
  'Ik hou van jou',
  'Mahal kita',
  'Anh yêu em',
  'ฉันรักคุณ',
  'Nakupenda',
  "Aloha au iā 'oe",
  'Aroha ahau ki a koe',
  'Tá grá agam duit',
  "Rwy'n dy garu di",
  'Maite zaitut',
  'Munakuyki',
  'Rohayhu',
  'Mo nifẹ rẹ',
  'Ngiyakuthanda',
  'Kocham cię',
  'Miluji tě',
  'Minä rakastan sinua',
  'دوستت دارم',
  'Saya cinta awak',
  'Jeg elsker deg',
  'Jeg elsker dig',
  'Ég elska þig',
  'Te iubesc',
];

export const WARM_WISHES_WORDS: readonly string[] = [
  'stay bright',
  'thank you',
  'thinking of you',
  'warmest wishes',
  'you matter',
  'keep blooming',
  'with gratitude',
  'always rooting',
  'bright days',
  'kind heart',
  'here for you',
  'gentle light',
];

export interface WordPackMeta {
  id: WordPackId;
  label: string;
  description: string;
}

export const WORD_PACKS: readonly WordPackMeta[] = [
  {
    id: 'botanical',
    label: 'Botanical Default',
    description: 'Curated words matched to the active flower species.',
  },
  {
    id: 'multilingual-love',
    label: 'Multilingual Love',
    description: 'Phrases of affection gathered across world languages.',
  },
  {
    id: 'warm-wishes',
    label: 'Warm Wishes',
    description: 'Everyday notes of gratitude, encouragement, and warmth.',
  },
  {
    id: 'custom',
    label: 'Custom Words',
    description: 'Up to five personal words or short phrases for the petals.',
  },
];

export function sanitizeCustomWords(words?: readonly string[]): string[] {
  if (!words || words.length === 0) {
    return [];
  }

  const sanitized: string[] = [];
  for (const raw of words) {
    const trimmed = raw.trim().slice(0, MAX_CUSTOM_WORD_LENGTH).trim();
    if (trimmed.length === 0) {
      continue;
    }
    sanitized.push(trimmed);
    if (sanitized.length >= MAX_CUSTOM_WORDS) {
      break;
    }
  }
  return sanitized;
}

function nonEmptyTokens(tokens: readonly string[], fallback: readonly string[]): string[] {
  return tokens.length > 0 ? [...tokens] : [...fallback];
}

export function resolvePartWords(
  flower: FlowerDefinition,
  part: BotanicalPart,
  pack: WordPackId,
  customWords?: readonly string[],
): string[] {
  const defaultPartTokens = flower.defaultTokens[part];

  if (pack === 'multilingual-love') {
    if (part === 'petal' || part === 'stem' || part === 'leaf') {
      return [...MULTILINGUAL_LOVE_WORDS];
    }
    return nonEmptyTokens(defaultPartTokens, MULTILINGUAL_LOVE_WORDS);
  }

  if (pack === 'warm-wishes' && part === 'petal') {
    return [...WARM_WISHES_WORDS];
  }

  if (pack === 'custom' && part === 'petal') {
    const custom = sanitizeCustomWords(customWords);
    if (custom.length > 0) {
      return custom;
    }
    return nonEmptyTokens(flower.defaultTokens.petal, ['bloom']);
  }

  return nonEmptyTokens(defaultPartTokens, ['bloom']);
}
