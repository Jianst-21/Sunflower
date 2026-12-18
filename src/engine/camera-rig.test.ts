import { describe, expect, it, vi } from 'vitest';
import {
  CAMERA_BOUNDS,
  CAMERA_UNLOCK_PROGRESS,
  CameraRig,
  DEFAULT_CAMERA_VIEW,
  PHASE_THRESHOLDS,
  getPhaseFromProgress,
  getProgressForPhase,
  type AnimationPhase,
  type CameraLike,
} from './camera-rig';

function makeMockCamera(): {
  camera: CameraLike;
  setPosition: ReturnType<typeof vi.fn>;
  lookAt: ReturnType<typeof vi.fn>;
} {
  const setPosition = vi.fn();
  const lookAt = vi.fn();
  return {
    camera: {
      position: { set: setPosition },
      lookAt,
    },
    setPosition,
    lookAt,
  };
}

describe('engine/camera-rig', () => {
  describe('phase helpers', () => {
    it('maps progress thresholds to the 4 sequential growth phases (stem -> bud -> bloom -> quote)', () => {
      expect(PHASE_THRESHOLDS).toEqual({
        stem: 0,
        bud: 0.34,
        bloom: 0.52,
        quote: 0.86,
      });
      expect(CAMERA_UNLOCK_PROGRESS).toBe(0.86);

      expect(getPhaseFromProgress(0)).toBe('stem');
      expect(getPhaseFromProgress(0.2)).toBe('stem');
      expect(getPhaseFromProgress(0.339)).toBe('stem');
      expect(getPhaseFromProgress(0.34)).toBe('bud');
      expect(getPhaseFromProgress(0.45)).toBe('bud');
      expect(getPhaseFromProgress(0.519)).toBe('bud');
      expect(getPhaseFromProgress(0.52)).toBe('bloom');
      expect(getPhaseFromProgress(0.72)).toBe('bloom');
      expect(getPhaseFromProgress(0.859)).toBe('bloom');
      expect(getPhaseFromProgress(0.86)).toBe('quote');
      expect(getPhaseFromProgress(0.9)).toBe('quote');
      expect(getPhaseFromProgress(1.0)).toBe('quote');
    });

    it('guards out-of-range and NaN progress values safely', () => {
      expect(getPhaseFromProgress(-0.5)).toBe('stem');
      expect(getPhaseFromProgress(Number.NaN)).toBe('stem');
      expect(getPhaseFromProgress(1.5)).toBe('quote');
    });

    it('maps each phase back to a canonical progress value inside that phase', () => {
      expect(getProgressForPhase('stem')).toBe(0.02);
      expect(getProgressForPhase('bud')).toBe(0.44);
      expect(getProgressForPhase('bloom')).toBe(0.62);
      expect(getProgressForPhase('quote')).toBe(0.9);

      const phases: AnimationPhase[] = ['stem', 'bud', 'bloom', 'quote'];
      for (const phase of phases) {
        expect(getPhaseFromProgress(getProgressForPhase(phase))).toBe(phase);
      }
    });
  });

  describe('CameraRig bounds and clamping', () => {
    it('clamps pitch to [minPitch, maxPitch] even under huge deltas', () => {
      const rig = new CameraRig(false);

      rig.orbitBy(0, 100);
      for (let i = 0; i < 180; i += 1) {
        rig.update(0.016, 0.5);
      }
      expect(rig.getState().pitch).toBeCloseTo(CAMERA_BOUNDS.maxPitch, 4);
      expect(rig.getState().pitch).toBeLessThanOrEqual(CAMERA_BOUNDS.maxPitch);

      rig.orbitBy(0, -200);
      for (let i = 0; i < 180; i += 1) {
        rig.update(0.016, 0.5);
      }
      expect(rig.getState().pitch).toBeCloseTo(CAMERA_BOUNDS.minPitch, 4);
      expect(rig.getState().pitch).toBeGreaterThanOrEqual(CAMERA_BOUNDS.minPitch);
    });

    it('clamps distance to [minDistance, maxDistance] even under huge deltas', () => {
      const rig = new CameraRig(false);

      rig.zoomBy(-100);
      for (let i = 0; i < 180; i += 1) {
        rig.update(0.016, 0.5);
      }
      expect(rig.getState().distance).toBeCloseTo(CAMERA_BOUNDS.minDistance, 4);
      expect(rig.getState().distance).toBeGreaterThanOrEqual(CAMERA_BOUNDS.minDistance);

      rig.zoomBy(200);
      for (let i = 0; i < 180; i += 1) {
        rig.update(0.016, 0.5);
      }
      expect(rig.getState().distance).toBeCloseTo(CAMERA_BOUNDS.maxDistance, 4);
      expect(rig.getState().distance).toBeLessThanOrEqual(CAMERA_BOUNDS.maxDistance);
    });
  });

  describe('manual override without snapping', () => {
    it('orbitBy disables autoTour immediately and transitions smoothly without snapping', () => {
      const rig = new CameraRig(true);
      for (let i = 0; i < 40; i += 1) {
        rig.update(0.05, 0.65);
      }
      const before = rig.getState();
      expect(before.autoTour).toBe(true);
      expect(before.distance).toBeLessThan(4.5);

      const deltaYaw = 0.25;
      const deltaPitch = -0.12;
      rig.orbitBy(deltaYaw, deltaPitch);

      const immediatelyAfterCall = rig.getState();
      expect(immediatelyAfterCall.autoTour).toBe(false);
      expect(immediatelyAfterCall.yaw).toBe(before.yaw);
      expect(immediatelyAfterCall.pitch).toBe(before.pitch);

      const afterFirstUpdate = rig.update(0.016, 0.65);
      expect(afterFirstUpdate.autoTour).toBe(false);
      expect(Math.abs(afterFirstUpdate.yaw - before.yaw)).toBeGreaterThan(0);
      expect(Math.abs(afterFirstUpdate.yaw - before.yaw)).toBeLessThanOrEqual(Math.abs(deltaYaw));
      expect(Math.abs(afterFirstUpdate.pitch - before.pitch)).toBeGreaterThan(0);
      expect(Math.abs(afterFirstUpdate.pitch - before.pitch)).toBeLessThanOrEqual(
        Math.abs(deltaPitch),
      );
      expect(afterFirstUpdate.distance).toBeCloseTo(before.distance, 6);
      expect(afterFirstUpdate.targetY).toBeCloseTo(before.targetY, 6);
    });

    it('zoomBy disables autoTour immediately and transitions smoothly without snapping', () => {
      const rig = new CameraRig(true);
      for (let i = 0; i < 40; i += 1) {
        rig.update(0.05, 0.65);
      }
      const before = rig.getState();
      expect(before.autoTour).toBe(true);

      const deltaDistance = 0.8;
      rig.zoomBy(deltaDistance);

      const immediatelyAfterCall = rig.getState();
      expect(immediatelyAfterCall.autoTour).toBe(false);
      expect(immediatelyAfterCall.distance).toBe(before.distance);

      const afterFirstUpdate = rig.update(0.016, 0.65);
      expect(afterFirstUpdate.autoTour).toBe(false);
      expect(Math.abs(afterFirstUpdate.distance - before.distance)).toBeGreaterThan(0);
      expect(Math.abs(afterFirstUpdate.distance - before.distance)).toBeLessThanOrEqual(
        Math.abs(deltaDistance),
      );
      expect(afterFirstUpdate.yaw).toBeCloseTo(before.yaw, 6);
      expect(afterFirstUpdate.pitch).toBeCloseTo(before.pitch, 6);
      expect(afterFirstUpdate.targetY).toBeCloseTo(before.targetY, 6);
    });
  });

  describe('reset, snapToDefault, and isSettled', () => {
    it('reset() smoothly returns to DEFAULT_CAMERA_VIEW and settles', () => {
      const rig = new CameraRig(false);
      rig.orbitBy(0.9, 0.5);
      rig.zoomBy(-2.0);
      for (let i = 0; i < 120; i += 1) {
        rig.update(0.016, 0.5);
      }
      expect(rig.isSettled()).toBe(true);

      rig.reset();
      expect(rig.isSettled()).toBe(false);

      const afterOneStep = rig.update(0.016, 0.5);
      expect(afterOneStep.yaw).not.toBeCloseTo(DEFAULT_CAMERA_VIEW.yaw, 2);

      for (let i = 0; i < 200; i += 1) {
        rig.update(0.016, 0.5);
      }
      const settled = rig.getState();
      expect(settled.yaw).toBeCloseTo(DEFAULT_CAMERA_VIEW.yaw, 4);
      expect(settled.pitch).toBeCloseTo(DEFAULT_CAMERA_VIEW.pitch, 4);
      expect(settled.distance).toBeCloseTo(DEFAULT_CAMERA_VIEW.distance, 4);
      expect(settled.targetY).toBeCloseTo(DEFAULT_CAMERA_VIEW.targetY, 4);
      expect(rig.isSettled()).toBe(true);
    });

    it('snapToDefault() immediately sets current and target to DEFAULT_CAMERA_VIEW', () => {
      const rig = new CameraRig(true);
      rig.orbitBy(1.2, -0.3);
      rig.update(0.05, 0.4);

      rig.snapToDefault();
      const state = rig.getState();
      expect(state.yaw).toBe(DEFAULT_CAMERA_VIEW.yaw);
      expect(state.pitch).toBe(DEFAULT_CAMERA_VIEW.pitch);
      expect(state.distance).toBe(DEFAULT_CAMERA_VIEW.distance);
      expect(state.targetY).toBe(DEFAULT_CAMERA_VIEW.targetY);
      expect(rig.isSettled()).toBe(true);
    });
  });

  describe('update, CameraLike integration, and 4-phase Auto-Tour', () => {
    it('invokes camera.position.set with finite coordinates and camera.lookAt', () => {
      const rig = new CameraRig(false);
      rig.snapToDefault();
      const { camera, setPosition, lookAt } = makeMockCamera();

      const state = rig.update(0.016, 0.5, camera);
      expect(setPosition).toHaveBeenCalledTimes(1);
      expect(lookAt).toHaveBeenCalledTimes(1);

      const [x, y, z] = setPosition.mock.calls[0] as [number, number, number];
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
      expect(Number.isFinite(z)).toBe(true);
      const radius = Math.hypot(x, y - state.targetY, z);
      expect(radius).toBeCloseTo(state.distance, 5);
      expect(lookAt).toHaveBeenCalledWith(0, state.targetY, 0);
    });

    it('handles dt = 0, negative dt, NaN dt, and huge dt spikes safely', () => {
      const rig = new CameraRig(false);
      rig.orbitBy(0.5, 0.2);
      const initial = rig.getState();

      const zeroStep = rig.update(0, 0.5);
      expect(zeroStep).toEqual(initial);

      const nanStep = rig.update(Number.NaN, Number.NaN);
      expect(nanStep).toEqual(initial);
      expect(Number.isFinite(nanStep.yaw)).toBe(true);
      expect(Number.isFinite(nanStep.pitch)).toBe(true);
      expect(Number.isFinite(nanStep.distance)).toBe(true);

      const negativeStep = rig.update(-1, 0.5);
      expect(negativeStep).toEqual(initial);

      const spikeStep = rig.update(10, 0.5);
      const clampedStep = new CameraRig(false);
      clampedStep.orbitBy(0.5, 0.2);
      const expected = clampedStep.update(0.1, 0.5);
      expect(spikeStep).toEqual(expected);
    });

    it('starts locked at the base of the stem when initialAutoTour is true and supports snapToTourStart()', () => {
      const rig = new CameraRig(true);
      const start = rig.getState();
      expect(start.autoTour).toBe(true);
      expect(start.targetY).toBeLessThan(-1.8);
      expect(start.distance).toBeLessThan(3.8);

      rig.orbitBy(0.8, 0.7);
      rig.update(0.05, 0.7);
      expect(rig.getState().autoTour).toBe(false);

      rig.snapToTourStart();
      const snapped = rig.getState();
      expect(snapped.autoTour).toBe(true);
      expect(snapped.targetY).toBeLessThan(-1.8);
      expect(snapped.distance).toBeLessThan(3.8);
      expect(rig.isSettled()).toBe(true);
    });

    it('tracks the sequential build height strictly upward (stem base -> mid stem -> bud -> petals -> pullback)', () => {
      const settleAt = (progress: number) => {
        const rig = new CameraRig(true);
        for (let i = 0; i < 160; i += 1) {
          rig.update(0.05, progress);
        }
        return rig.getState();
      };

      const stemBase = settleAt(0.0);
      const stemMid = settleAt(0.18);
      const stemTop = settleAt(0.32);
      const budOverhead = settleAt(0.52);
      const bloomOverhead = settleAt(0.68);
      const quote = settleAt(1.0);

      expect(stemBase.targetY).toBeLessThan(-1.8);
      expect(stemBase.distance).toBeLessThan(3.8);
      expect(stemMid.targetY).toBeGreaterThan(stemBase.targetY);
      expect(stemTop.targetY).toBeGreaterThan(stemMid.targetY);
      expect(budOverhead.targetY).toBeGreaterThan(stemTop.targetY);
      // Camera rises into a true top-down overhead POV as the flower begins to bloom (mekar).
      expect(budOverhead.pitch).toBeGreaterThan(0.85);
      expect(bloomOverhead.pitch).toBeGreaterThan(0.85);
      expect(bloomOverhead.distance).toBeGreaterThan(budOverhead.distance);

      expect(quote.distance).toBeCloseTo(7.2, 1);
      expect(quote.pitch).toBeCloseTo(0.18, 1);
      expect(quote.targetY).toBeCloseTo(0.05, 2);
      expect(Math.abs(quote.roll)).toBeLessThan(0.01);
      expect(Math.abs(quote.targetX)).toBeLessThan(0.01);
    });

    it('sweeps yaw continuously in one direction with cinema banking roll and shortest-path reset', () => {
      const rig = new CameraRig(true);
      const samples: number[] = [];
      let maxAbsRoll = 0;

      for (let step = 0; step <= 40; step += 1) {
        const p = step / 40;
        const state = rig.update(0.05, p);
        samples.push(state.yaw);
        maxAbsRoll = Math.max(maxAbsRoll, Math.abs(state.roll));
      }

      // Continuous sweeping orbit: net forward yaw > 3 radians with no large mid-flight reversal.
      expect(samples[samples.length - 1] - samples[0]).toBeGreaterThan(3.0);
      for (let i = 1; i < samples.length; i += 1) {
        expect(samples[i] - samples[i - 1]).toBeGreaterThanOrEqual(-0.02);
      }
      // Visible banking tilt during the sweeping climb and petal fly-through.
      expect(maxAbsRoll).toBeGreaterThan(0.04);

      // After settling near 2*PI + 0.22, reset() takes the shortest angular path (<= PI).
      for (let i = 0; i < 120; i += 1) {
        rig.update(0.05, 1.0);
      }
      const beforeReset = rig.getState().yaw;
      rig.reset();
      const firstResetStep = rig.update(0.016, 1.0);
      expect(Math.abs(firstResetStep.yaw - beforeReset)).toBeLessThan(0.3);
    });

    it('applies subtle organic breathing only when activeBreathing is enabled', () => {
      const rig = new CameraRig(true);
      for (let i = 0; i < 160; i += 1) {
        rig.update(0.05, 1.0);
      }
      const { camera: camStatic, setPosition: posStatic } = makeMockCamera();
      const { camera: camAlive, setPosition: posAlive } = makeMockCamera();

      rig.update(0, 1.0, camStatic, 3.2, false);
      rig.update(0, 1.0, camAlive, 3.2, true);

      const pStatic = posStatic.mock.calls[0] as [number, number, number];
      const pAlive = posAlive.mock.calls[0] as [number, number, number];
      const delta = Math.hypot(
        pAlive[0] - pStatic[0],
        pAlive[1] - pStatic[1],
        pAlive[2] - pStatic[2],
      );
      expect(delta).toBeGreaterThan(0.01);
      expect(delta).toBeLessThan(0.6);
    });
  });
});
