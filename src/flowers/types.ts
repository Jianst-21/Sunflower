import type { Quat, Vec3 } from '../core/math';

export type FlowerId = 'sunflower' | 'rose' | 'lily' | 'tulip' | 'bouquet';

export type BloomCount = 1 | 3 | 5;

export function supportsMultiBloom(flowerId: FlowerId): boolean {
  return flowerId === 'rose' || flowerId === 'lily' || flowerId === 'tulip';
}

export function normalizeBloomCount(
  flowerId: FlowerId,
  value?: unknown,
): BloomCount {
  if (!supportsMultiBloom(flowerId)) {
    return 1;
  }
  return value === 3 || value === 5 ? value : 1;
}

export type BotanicalPart = 'center' | 'petal' | 'stem' | 'leaf' | 'wrap' | 'butterfly';

export type WordPackId = 'botanical' | 'multilingual-love' | 'warm-wishes' | 'custom';

export type PetalFontStyle = 'serif' | 'mono';

export type InstanceBloomStyle = 'fold' | 'enclosed' | 'radial';

export interface WordInstanceSpec {
  startPos: Vec3;
  targetPos: Vec3;
  orient: Quat;
  part: BotanicalPart;
  /** RGB channels in [0, 255]. */
  color: readonly [number, number, number];
  bloomDelay: number;
  swayWeight: number;
  scale: number;
  tokenIndexHint: number;
  /** Optional local bloom pivot for multi-flower arrangements. */
  bloomPivot?: Vec3;
  /** Optional unit local bloom axis for multi-flower arrangements. */
  bloomAxis?: Vec3;
  /** Optional local bloom scale (default 1) for multi-flower arrangements. */
  bloomScale?: number;
  /** Optional bloom style ('fold' | 'enclosed' | 'radial'). */
  bloomStyle?: InstanceBloomStyle;
}

export interface FlowerPalette {
  id: string;
  label: string;
  /** RGB channels in [0, 255]. */
  center: readonly [number, number, number];
  petalInner: readonly [number, number, number];
  petalOuter: readonly [number, number, number];
  stem: readonly [number, number, number];
  leaf: readonly [number, number, number];
  wrap?: readonly [number, number, number];
  butterfly?: readonly [number, number, number];
}

export interface FlowerDefinition {
  id: FlowerId;
  name: string;
  subtitle: string;
  defaultTokens: Record<BotanicalPart, string[]>;
  codeLines: string[];
  generatePoints: (
    budget: number,
    palette: FlowerPalette,
    bloomCount?: BloomCount,
  ) => WordInstanceSpec[];
}
