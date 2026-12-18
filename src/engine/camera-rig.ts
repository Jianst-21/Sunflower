import { clamp, lerp, smoothstep } from '../core/math';

export interface CameraLike {
  position: { set(x: number, y: number, z: number): unknown };
  lookAt(x: number, y: number, z: number): void;
}

export type AnimationPhase = 'bud' | 'stem' | 'bloom' | 'quote';

export const PHASE_THRESHOLDS = {
  bud: 0,
  stem: 0.25,
  bloom: 0.45,
  quote: 0.85,
} as const;

export const CAMERA_BOUNDS = {
  minPitch: -0.58,
  maxPitch: 1.15,
  minDistance: 2.3,
  maxDistance: 10.5,
} as const;

export const DEFAULT_CAMERA_VIEW = {
  yaw: 0.22,
  pitch: 0.22,
  distance: 6.4,
  targetY: -0.15,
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

const CAMERA_DAMPING = 8;
const MAX_DT_SECONDS = 0.1;
const SETTLED_EPSILON = 1e-4;

const TOUR_KEYFRAMES: ReadonlyArray<{ progress: number; pose: CameraPose }> = [
  { progress: 0.0, pose: { yaw: -0.28, pitch: 0.24, distance: 7.4, targetY: -0.1 } },
  { progress: 0.25, pose: { yaw: 0.08, pitch: 0.18, distance: 7.1, targetY: -0.2 } },
  { progress: 0.45, pose: { yaw: 0.52, pitch: -0.18, distance: 5.8, targetY: -0.6 } },
  { progress: 0.65, pose: { yaw: 0.82, pitch: 0.48, distance: 3.8, targetY: 0.55 } },
  { progress: 0.85, pose: { yaw: 0.16, pitch: 0.2, distance: 6.25, targetY: -0.14 } },
  { progress: 1.0, pose: { yaw: 0.22, pitch: 0.18, distance: 6.4, targetY: -0.15 } },
];

const CANONICAL_PHASE_PROGRESS: Record<AnimationPhase, number> = {
  bud: 0.02,
  stem: 0.26,
  bloom: 0.5,
  quote: 0.9,
};

/** Maps normalized animation progress [0, 1] to the active choreography phase. */
export function getPhaseFromProgress(progress: number): AnimationPhase {
  const p = Number.isFinite(progress) ? progress : 0;
  if (p < PHASE_THRESHOLDS.stem) {
    return 'bud';
  }
  if (p < PHASE_THRESHOLDS.bloom) {
    return 'stem';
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
      const alpha = 1 - Math.exp(-CAMERA_DAMPING * dt);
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
