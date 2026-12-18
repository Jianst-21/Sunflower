import { clamp, lerp, smoothstep } from '../core/math';

export interface CameraLike {
  position: { set(x: number, y: number, z: number): unknown };
  lookAt(x: number, y: number, z: number): void;
}

export type AnimationPhase = 'bud' | 'stem' | 'bloom' | 'quote';

export const PHASE_THRESHOLDS = {
  stem: 0,
  bud: 0.42,
  bloom: 0.56,
  quote: 0.86,
} as const;

export const CAMERA_UNLOCK_PROGRESS = PHASE_THRESHOLDS.quote;

export const CAMERA_BOUNDS = {
  minPitch: -0.82,
  maxPitch: 1.15,
  minDistance: 2.0,
  maxDistance: 10.5,
} as const;

export const DEFAULT_CAMERA_VIEW = {
  yaw: 0.22,
  pitch: 0.18,
  distance: 7.2,
  targetY: 0.05,
} as const;

export interface CameraRigState {
  yaw: number;
  pitch: number;
  distance: number;
  targetY: number;
  autoTour: boolean;
}

interface CameraPose {
  yaw: number;
  pitch: number;
  distance: number;
  targetY: number;
}

const AUTO_TOUR_DAMPING = 4.2;
const MANUAL_DAMPING = 8.5;
const MAX_DT_SECONDS = 0.1;
const SETTLED_EPSILON = 1e-4;

const TOUR_KEYFRAMES: ReadonlyArray<{ progress: number; pose: CameraPose }> = [
  { progress: 0.0, pose: { yaw: -0.25, pitch: -0.22, distance: 3.15, targetY: -2.15 } },
  { progress: 0.2, pose: { yaw: 0.22, pitch: -0.18, distance: 3.25, targetY: -1.15 } },
  { progress: 0.4, pose: { yaw: 0.62, pitch: -0.1, distance: 3.15, targetY: 0.05 } },
  { progress: 0.55, pose: { yaw: 0.92, pitch: 0.26, distance: 2.85, targetY: 0.78 } },
  { progress: 0.72, pose: { yaw: 1.32, pitch: 0.48, distance: 4.15, targetY: 0.72 } },
  { progress: 0.86, pose: { yaw: 0.36, pitch: 0.22, distance: 6.85, targetY: 0.12 } },
  { progress: 1.0, pose: { yaw: 0.22, pitch: 0.18, distance: 7.2, targetY: 0.05 } },
];

const CANONICAL_PHASE_PROGRESS: Record<AnimationPhase, number> = {
  stem: 0.02,
  bud: 0.44,
  bloom: 0.62,
  quote: 0.9,
};

/** Maps normalized animation progress [0, 1] to the active sequential growth phase. */
export function getPhaseFromProgress(progress: number): AnimationPhase {
  const p = Number.isFinite(progress) ? progress : 0;
  if (p < PHASE_THRESHOLDS.bud) {
    return 'stem';
  }
  if (p < PHASE_THRESHOLDS.bloom) {
    return 'bud';
  }
  if (p < PHASE_THRESHOLDS.quote) {
    return 'bloom';
  }
  return 'quote';
}

/** Returns a representative normalized progress inside the given phase. */
export function getProgressForPhase(phase: AnimationPhase): number {
  return CANONICAL_PHASE_PROGRESS[phase];
}

function sampleAutoTourPose(progress: number): CameraPose {
  const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);

  for (let i = 0; i < TOUR_KEYFRAMES.length - 1; i += 1) {
    const start = TOUR_KEYFRAMES[i];
    const end = TOUR_KEYFRAMES[i + 1];
    if (p <= end.progress || i === TOUR_KEYFRAMES.length - 2) {
      const t = smoothstep(start.progress, end.progress, p);
      return {
        yaw: lerp(start.pose.yaw, end.pose.yaw, t),
        pitch: lerp(start.pose.pitch, end.pose.pitch, t),
        distance: lerp(start.pose.distance, end.pose.distance, t),
        targetY: lerp(start.pose.targetY, end.pose.targetY, t),
      };
    }
  }

  return TOUR_KEYFRAMES[TOUR_KEYFRAMES.length - 1].pose;
}

/** Spherical damped camera controller with 4-phase cinematic Auto-Tour. */
export class CameraRig {
  private yaw: number = DEFAULT_CAMERA_VIEW.yaw;
  private pitch: number = DEFAULT_CAMERA_VIEW.pitch;
  private distance: number = DEFAULT_CAMERA_VIEW.distance;
  private targetY: number = DEFAULT_CAMERA_VIEW.targetY;

  private targetYaw: number = DEFAULT_CAMERA_VIEW.yaw;
  private targetPitch: number = DEFAULT_CAMERA_VIEW.pitch;
  private targetDistance: number = DEFAULT_CAMERA_VIEW.distance;
  private targetTargetY: number = DEFAULT_CAMERA_VIEW.targetY;

  private autoTour: boolean;

  constructor(initialAutoTour = true) {
    this.autoTour = initialAutoTour;
    if (initialAutoTour) {
      this.snapToTourStart();
    }
  }

  private releaseAutoTour(): void {
    if (!this.autoTour) {
      return;
    }
    // Sync targets from current damped pose before handing control to user input so nothing snaps.
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
    this.targetDistance = this.distance;
    this.targetTargetY = this.targetY;
    this.autoTour = false;
  }

  orbitBy(deltaYaw: number, deltaPitch: number): void {
    this.releaseAutoTour();
    const safeYaw = Number.isFinite(deltaYaw) ? deltaYaw : 0;
    const safePitch = Number.isFinite(deltaPitch) ? deltaPitch : 0;
    this.targetYaw += safeYaw;
    this.targetPitch = clamp(
      this.targetPitch + safePitch,
      CAMERA_BOUNDS.minPitch,
      CAMERA_BOUNDS.maxPitch,
    );
  }

  zoomBy(deltaDistance: number): void {
    this.releaseAutoTour();
    const safeDistance = Number.isFinite(deltaDistance) ? deltaDistance : 0;
    this.targetDistance = clamp(
      this.targetDistance + safeDistance,
      CAMERA_BOUNDS.minDistance,
      CAMERA_BOUNDS.maxDistance,
    );
  }

  setAutoTour(enabled: boolean): void {
    if (!enabled) {
      this.releaseAutoTour();
      return;
    }
    this.autoTour = true;
  }

  reset(): void {
    this.autoTour = false;
    this.targetYaw = DEFAULT_CAMERA_VIEW.yaw;
    this.targetPitch = DEFAULT_CAMERA_VIEW.pitch;
    this.targetDistance = DEFAULT_CAMERA_VIEW.distance;
    this.targetTargetY = DEFAULT_CAMERA_VIEW.targetY;
  }

  snapToDefault(): void {
    this.autoTour = false;
    this.yaw = DEFAULT_CAMERA_VIEW.yaw;
    this.pitch = DEFAULT_CAMERA_VIEW.pitch;
    this.distance = DEFAULT_CAMERA_VIEW.distance;
    this.targetY = DEFAULT_CAMERA_VIEW.targetY;
    this.targetYaw = DEFAULT_CAMERA_VIEW.yaw;
    this.targetPitch = DEFAULT_CAMERA_VIEW.pitch;
    this.targetDistance = DEFAULT_CAMERA_VIEW.distance;
    this.targetTargetY = DEFAULT_CAMERA_VIEW.targetY;
  }

  snapToTourStart(): void {
    const startPose = TOUR_KEYFRAMES[0].pose;
    this.autoTour = true;
    this.yaw = startPose.yaw;
    this.pitch = startPose.pitch;
    this.distance = startPose.distance;
    this.targetY = startPose.targetY;
    this.targetYaw = startPose.yaw;
    this.targetPitch = startPose.pitch;
    this.targetDistance = startPose.distance;
    this.targetTargetY = startPose.targetY;
  }

  update(dtSeconds: number, progress: number, camera?: CameraLike): CameraRigState {
    const dt = Number.isFinite(dtSeconds) ? clamp(dtSeconds, 0, MAX_DT_SECONDS) : 0;

    if (this.autoTour) {
      const tourPose = sampleAutoTourPose(progress);
      this.targetYaw = tourPose.yaw;
      this.targetPitch = clamp(tourPose.pitch, CAMERA_BOUNDS.minPitch, CAMERA_BOUNDS.maxPitch);
      this.targetDistance = clamp(
        tourPose.distance,
        CAMERA_BOUNDS.minDistance,
        CAMERA_BOUNDS.maxDistance,
      );
      this.targetTargetY = tourPose.targetY;
    }

    if (dt > 0) {
      const damping = this.autoTour ? AUTO_TOUR_DAMPING : MANUAL_DAMPING;
      const alpha = 1 - Math.exp(-damping * dt);
      this.yaw = lerp(this.yaw, this.targetYaw, alpha);
      this.pitch = clamp(
        lerp(this.pitch, this.targetPitch, alpha),
        CAMERA_BOUNDS.minPitch,
        CAMERA_BOUNDS.maxPitch,
      );
      this.distance = clamp(
        lerp(this.distance, this.targetDistance, alpha),
        CAMERA_BOUNDS.minDistance,
        CAMERA_BOUNDS.maxDistance,
      );
      this.targetY = lerp(this.targetY, this.targetTargetY, alpha);
    }

    if (camera) {
      const cosPitch = Math.cos(this.pitch);
      const x = this.distance * cosPitch * Math.sin(this.yaw);
      const y = this.targetY + this.distance * Math.sin(this.pitch);
      const z = this.distance * cosPitch * Math.cos(this.yaw);
      camera.position.set(x, y, z);
      camera.lookAt(0, this.targetY, 0);
    }

    return this.getState();
  }

  isSettled(): boolean {
    return (
      Math.abs(this.yaw - this.targetYaw) < SETTLED_EPSILON &&
      Math.abs(this.pitch - this.targetPitch) < SETTLED_EPSILON &&
      Math.abs(this.distance - this.targetDistance) < SETTLED_EPSILON &&
      Math.abs(this.targetY - this.targetTargetY) < SETTLED_EPSILON
    );
  }

  getState(): CameraRigState {
    return {
      yaw: this.yaw,
      pitch: this.pitch,
      distance: this.distance,
      targetY: this.targetY,
      autoTour: this.autoTour,
    };
  }
}
