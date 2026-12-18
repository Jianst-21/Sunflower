export type QualityTier = 'high' | 'medium' | 'low';

export interface TierConfig {
  tier: QualityTier;
  maxInstances: number;
  dustCount: number;
  dprCap: number;
  quadScale: number;
  atlasSize: number;
}

export interface DeviceHints {
  width?: number;
  dpr?: number;
  memoryGb?: number;
  cores?: number;
  coarsePointer?: boolean;
}

function normalizeDpr(rawDpr?: number): number {
  const fallback =
    typeof window !== 'undefined' &&
    typeof window.devicePixelRatio === 'number'
      ? window.devicePixelRatio
      : 1;
  const candidate = rawDpr !== undefined ? rawDpr : fallback;
  if (!Number.isFinite(candidate) || candidate <= 0) {
    return 1;
  }
  return Math.max(1, candidate);
}

function buildTierConfig(tier: QualityTier, rawDpr?: number): TierConfig {
  const dpr = normalizeDpr(rawDpr);
  switch (tier) {
    case 'high':
      return {
        tier: 'high',
        maxInstances: 14000,
        dustCount: 240,
        dprCap: Math.min(dpr, 2),
        quadScale: 1.0,
        atlasSize: 2048,
      };
    case 'medium':
      return {
        tier: 'medium',
        maxInstances: 6000,
        dustCount: 80,
        dprCap: Math.min(dpr, 1.5),
        quadScale: 1.35,
        atlasSize: 1024,
      };
    case 'low':
      return {
        tier: 'low',
        maxInstances: 3000,
        dustCount: 0,
        dprCap: 1,
        quadScale: 1.65,
        atlasSize: 1024,
      };
  }
}

export function detectDeviceTier(hints?: DeviceHints): TierConfig {
  const defaultWidth =
    typeof window !== 'undefined' &&
    Number.isFinite(window.innerWidth) &&
    window.innerWidth > 0
      ? window.innerWidth
      : 1280;

  const width =
    hints?.width !== undefined &&
    Number.isFinite(hints.width) &&
    hints.width > 0
      ? hints.width
      : defaultWidth;

  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number })
      : undefined;

  const rawMemory = hints?.memoryGb ?? nav?.deviceMemory;
  const memoryGb =
    typeof rawMemory === 'number' &&
    Number.isFinite(rawMemory) &&
    rawMemory > 0
      ? rawMemory
      : undefined;

  const rawCores = hints?.cores ?? nav?.hardwareConcurrency;
  const cores =
    typeof rawCores === 'number' && Number.isFinite(rawCores) && rawCores > 0
      ? rawCores
      : undefined;

  const coarsePointer =
    typeof hints?.coarsePointer === 'boolean'
      ? hints.coarsePointer
      : typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : false;

  let tier: QualityTier = 'high';
  if (
    (memoryGb !== undefined && memoryGb <= 2) ||
    (cores !== undefined && cores <= 2)
  ) {
    tier = 'low';
  } else if (width < 900 || coarsePointer) {
    tier = 'medium';
  }

  return buildTierConfig(tier, hints?.dpr);
}

export function stepDownTier(
  current: QualityTier,
  rawDpr?: number,
): TierConfig | null {
  if (current === 'high') {
    return buildTierConfig('medium', rawDpr);
  }
  if (current === 'medium') {
    return buildTierConfig('low', rawDpr);
  }
  return null;
}
