import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectDeviceTier, stepDownTier } from './device-tier';

describe('core/device-tier', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('detectDeviceTier', () => {
    it('selects medium tier and caps DPR at 1.5 for mobile width 375px with dpr 3', () => {
      const cfg = detectDeviceTier({
        width: 375,
        dpr: 3,
        memoryGb: 4,
        cores: 6,
        coarsePointer: true,
      });

      expect(cfg).toEqual({
        tier: 'medium',
        maxInstances: 6000,
        dustCount: 80,
        dprCap: 1.5,
        quadScale: 1.35,
        atlasSize: 1024,
      });
    });

    it('selects medium tier when coarsePointer is true even on wide screens', () => {
      const cfg = detectDeviceTier({
        width: 1024,
        dpr: 2,
        memoryGb: 8,
        cores: 8,
        coarsePointer: true,
      });

      expect(cfg.tier).toBe('medium');
      expect(cfg.dprCap).toBe(1.5);
      expect(cfg.maxInstances).toBe(6000);
    });

    it('selects low tier for low memory (<= 2GB)', () => {
      const cfg = detectDeviceTier({
        width: 1440,
        dpr: 2,
        memoryGb: 2,
        cores: 8,
        coarsePointer: false,
      });

      expect(cfg).toEqual({
        tier: 'low',
        maxInstances: 3000,
        dustCount: 0,
        dprCap: 1,
        quadScale: 1.65,
        atlasSize: 1024,
      });
    });

    it('selects low tier for low CPU core count (<= 2)', () => {
      const cfg = detectDeviceTier({
        width: 1440,
        dpr: 2,
        memoryGb: 8,
        cores: 2,
        coarsePointer: false,
      });

      expect(cfg.tier).toBe('low');
      expect(cfg.dprCap).toBe(1);
      expect(cfg.maxInstances).toBe(3000);
    });

    it('selects high tier and caps DPR at 2 for capable desktop (1440px, dpr 2.5)', () => {
      const cfg = detectDeviceTier({
        width: 1440,
        dpr: 2.5,
        memoryGb: 8,
        cores: 8,
        coarsePointer: false,
      });

      expect(cfg).toEqual({
        tier: 'high',
        maxInstances: 14000,
        dustCount: 240,
        dprCap: 2,
        quadScale: 1.0,
        atlasSize: 2048,
      });
    });

    it('guards invalid or non-positive DPR values with minimum 1', () => {
      const cases = [0, -2, Number.NaN, Number.POSITIVE_INFINITY, 0.5];
      for (const badDpr of cases) {
        const cfg = detectDeviceTier({
          width: 1440,
          dpr: badDpr,
          memoryGb: 8,
          cores: 8,
          coarsePointer: false,
        });
        expect(cfg.dprCap).toBe(1);
        expect(Number.isFinite(cfg.dprCap)).toBe(true);
      }
    });

    it('handles missing browser globals safely', () => {
      vi.stubGlobal('window', undefined);
      vi.stubGlobal('navigator', undefined);

      const cfg = detectDeviceTier();
      expect(cfg.tier).toBe('high');
      expect(cfg.dprCap).toBe(1);
      expect(cfg.maxInstances).toBe(14000);
    });
  });

  describe('stepDownTier', () => {
    it('steps down high -> medium -> low -> null', () => {
      const med = stepDownTier('high', 3);
      expect(med).toEqual({
        tier: 'medium',
        maxInstances: 6000,
        dustCount: 80,
        dprCap: 1.5,
        quadScale: 1.35,
        atlasSize: 1024,
      });

      const low = stepDownTier('medium', 3);
      expect(low).toEqual({
        tier: 'low',
        maxInstances: 3000,
        dustCount: 0,
        dprCap: 1,
        quadScale: 1.65,
        atlasSize: 1024,
      });

      expect(stepDownTier('low', 3)).toBeNull();
    });

    it('guards invalid rawDpr in stepDownTier', () => {
      const med = stepDownTier('high', -1);
      expect(med?.dprCap).toBe(1);
    });
  });
});
