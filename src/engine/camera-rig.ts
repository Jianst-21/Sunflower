import { clamp, lerp } from '../core/math';

export interface CameraLike {
  position: { set(x: number, y: number, z: number): unknown };
  lookAt(x: number, y: number, z: number): void;
  up?: { set(x: number, y: number, z: number): unknown };
  fov?: number;
  updateProjectionMatrix?: () => void;
}

export type AnimationPhase = 'stem' | 'bud' | 'bloom' | 'quote';

export const PHASE_THRESHOLDS = {
  stem: 0,
  bud: 0.34,
  bloom: 0.52,
  quote: 0.86,
} as const;

export const CAMERA_UNLOCK_PROGRESS = PHASE_THRESHOLDS.quote;

export const CAMERA_BOUNDS = {
  minPitch: -0.82,
  maxPitch: 1.32,
  minDistance: 2.0,
  maxDistance: 10.5,
} as const;

export const DEFAULT_CAMERA_VIEW = {
  yaw: 0.22,
  pitch: 0.18,
  distance: 7.2,
  targetY: 0.05,
} as const;

const DEFAULT_FOV = 42;
const TWO_PI = Math.PI * 2;

export interface CameraRigState {
  yaw: number;
  pitch: number;
  distance: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  roll: number;
  fov: number;
  autoTour: boolean;
}

interface CameraPose {
  yaw: number;
  pitch: number;
  distance: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  roll: number;
  fov: number;
}

const AUTO_TOUR_DAMPING = 5.2;
const MANUAL_DAMPING = 8.5;
const MAX_DT_SECONDS = 0.1;
const SETTLED_EPSILON = 1e-4;

/**
 * Unbroken 360-degree cinema crane path sampled via a C1-continuous Catmull-Rom spline:
 * stem base -> sweeping past leaves -> rising OVER the closed bud into high top-down POV
 * -> orbiting directly ABOVE as petals physically bloom (mekar) open -> hero pullback & settle.
 */
const TOUR_KEYFRAMES: ReadonlyArray<{ progress: number; pose: CameraPose }> = [
  {
    progress: 0.0,
    pose: { yaw: -0.55, pitch: -0.28, distance: 3.1, targetX: 0.06, targetY: -2.15, targetZ: 0.04, roll: -0.06, fov: 48 },
  },
  {
    progress: 0.18,
    pose: { yaw: 0.3, pitch: -0.38, distance: 2.95, targetX: 0.22, targetY: -1.15, targetZ: -0.08, roll: 0.08, fov: 49 },
  },
  {
    progress: 0.34,
    pose: { yaw: 1.25, pitch: 0.15, distance: 3.05, targetX: -0.14, targetY: 0.18, targetZ: 0.1, roll: -0.08, fov: 48 },
  },
  {
    progress: 0.5,
    pose: { yaw: 2.25, pitch: 1.08, distance: 3.45, targetX: 0.04, targetY: 0.82, targetZ: -0.04, roll: 0.06, fov: 46 },
  },
  {
    progress: 0.68,
    pose: { yaw: 3.55, pitch: 1.12, distance: 4.35, targetX: -0.05, targetY: 0.78, targetZ: 0.04, roll: -0.05, fov: 46 },
  },
  {
    progress: 0.8,
    pose: { yaw: 4.75, pitch: 0.72, distance: 5.45, targetX: 0.02, targetY: 0.45, targetZ: 0.0, roll: 0.03, fov: 44 },
  },
  {
    progress: 0.9,
    pose: { yaw: 5.85, pitch: 0.26, distance: 6.75, targetX: 0.0, targetY: 0.12, targetZ: 0.0, roll: 0.0, fov: 43 },
  },
  {
    progress: 1.0,
    pose: {
      yaw: DEFAULT_CAMERA_VIEW.yaw + TWO_PI,
      pitch: DEFAULT_CAMERA_VIEW.pitch,
      distance: DEFAULT_CAMERA_VIEW.distance,
      targetX: 0.0,
      targetY: DEFAULT_CAMERA_VIEW.targetY,
      targetZ: 0.0,
      roll: 0.0,
      fov: DEFAULT_FOV,
    },
  },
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

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function sampleAutoTourPose(progress: number): CameraPose {
  const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  const lastIndex = TOUR_KEYFRAMES.length - 1;

  if (p <= TOUR_KEYFRAMES[0].progress) {
    return TOUR_KEYFRAMES[0].pose;
  }
  if (p >= TOUR_KEYFRAMES[lastIndex].progress) {
    return TOUR_KEYFRAMES[lastIndex].pose;
  }

  for (let i = 0; i < lastIndex; i += 1) {
    const start = TOUR_KEYFRAMES[i];
    const end = TOUR_KEYFRAMES[i + 1];
    if (p <= end.progress || i === lastIndex - 1) {
      const span = Math.max(1e-6, end.progress - start.progress);
      const t = clamp((p - start.progress) / span, 0, 1);
      const k0 = TOUR_KEYFRAMES[Math.max(0, i - 1)].pose;
      const k1 = start.pose;
      const k2 = end.pose;
      const k3 = TOUR_KEYFRAMES[Math.min(lastIndex, i + 2)].pose;

      return {
        yaw: catmullRom(k0.yaw, k1.yaw, k2.yaw, k3.yaw, t),
        pitch: catmullRom(k0.pitch, k1.pitch, k2.pitch, k3.pitch, t),
        distance: catmullRom(k0.distance, k1.distance, k2.distance, k3.distance, t),
        targetX: catmullRom(k0.targetX, k1.targetX, k2.targetX, k3.targetX, t),
        targetY: catmullRom(k0.targetY, k1.targetY, k2.targetY, k3.targetY, t),
        targetZ: catmullRom(k0.targetZ, k1.targetZ, k2.targetZ, k3.targetZ, t),
        roll: catmullRom(k0.roll, k1.roll, k2.roll, k3.roll, t),
        fov: clamp(catmullRom(k0.fov, k1.fov, k2.fov, k3.fov, t), 34, 60),
      };
    }
  }

  return TOUR_KEYFRAMES[lastIndex].pose;
}

function wrapAngleNear(current: number, reference: number): number {
  const delta = ((current - reference + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
  return reference + delta;
}

/** Spherical damped camera controller with C1-continuous Catmull-Rom cinema Auto-Tour. */
export class CameraRig {
  private yaw: number = DEFAULT_CAMERA_VIEW.yaw;
  private pitch: number = DEFAULT_CAMERA_VIEW.pitch;
  private distance: number = DEFAULT_CAMERA_VIEW.distance;
  private targetX = 0;
  private targetY: number = DEFAULT_CAMERA_VIEW.targetY;
  private targetZ = 0;
  private roll = 0;
  private fov = DEFAULT_FOV;

  private targetYaw: number = DEFAULT_CAMERA_VIEW.yaw;
  private targetPitch: number = DEFAULT_CAMERA_VIEW.pitch;
  private targetDistance: number = DEFAULT_CAMERA_VIEW.distance;
  private targetTargetX = 0;
  private targetTargetY: number = DEFAULT_CAMERA_VIEW.targetY;
  private targetTargetZ = 0;
  private targetRoll = 0;
  private targetFov = DEFAULT_FOV;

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
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
    this.targetDistance = this.distance;
    this.targetTargetX = 0;
    this.targetTargetY = this.targetY;
    this.targetTargetZ = 0;
    this.targetRoll = 0;
    this.targetFov = DEFAULT_FOV;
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
    this.targetYaw = wrapAngleNear(DEFAULT_CAMERA_VIEW.yaw, this.yaw);
    this.targetPitch = DEFAULT_CAMERA_VIEW.pitch;
    this.targetDistance = DEFAULT_CAMERA_VIEW.distance;
    this.targetTargetX = 0;
    this.targetTargetY = DEFAULT_CAMERA_VIEW.targetY;
    this.targetTargetZ = 0;
    this.targetRoll = 0;
    this.targetFov = DEFAULT_FOV;
  }

  snapToDefault(): void {
    this.autoTour = false;
    this.yaw = DEFAULT_CAMERA_VIEW.yaw;
    this.pitch = DEFAULT_CAMERA_VIEW.pitch;
    this.distance = DEFAULT_CAMERA_VIEW.distance;
    this.targetX = 0;
    this.targetY = DEFAULT_CAMERA_VIEW.targetY;
    this.targetZ = 0;
    this.roll = 0;
    this.fov = DEFAULT_FOV;
    this.targetYaw = DEFAULT_CAMERA_VIEW.yaw;
    this.targetPitch = DEFAULT_CAMERA_VIEW.pitch;
    this.targetDistance = DEFAULT_CAMERA_VIEW.distance;
    this.targetTargetX = 0;
    this.targetTargetY = DEFAULT_CAMERA_VIEW.targetY;
    this.targetTargetZ = 0;
    this.targetRoll = 0;
    this.targetFov = DEFAULT_FOV;
  }

  snapToTourStart(): void {
    const startPose = TOUR_KEYFRAMES[0].pose;
    this.autoTour = true;
    this.yaw = startPose.yaw;
    this.pitch = startPose.pitch;
    this.distance = startPose.distance;
    this.targetX = startPose.targetX;
    this.targetY = startPose.targetY;
    this.targetZ = startPose.targetZ;
    this.roll = startPose.roll;
    this.fov = startPose.fov;
    this.targetYaw = startPose.yaw;
    this.targetPitch = startPose.pitch;
    this.targetDistance = startPose.distance;
    this.targetTargetX = startPose.targetX;
    this.targetTargetY = startPose.targetY;
    this.targetTargetZ = startPose.targetZ;
    this.targetRoll = startPose.roll;
    this.targetFov = startPose.fov;
  }

  update(
    dtSeconds: number,
    progress: number,
    camera?: CameraLike,
    timeSeconds = 0,
    activeBreathing = false,
  ): CameraRigState {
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
      this.targetTargetX = tourPose.targetX;
      this.targetTargetY = tourPose.targetY;
      this.targetTargetZ = tourPose.targetZ;
      this.targetRoll = tourPose.roll;
      this.targetFov = tourPose.fov;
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
      this.targetX = lerp(this.targetX, this.targetTargetX, alpha);
      this.targetY = lerp(this.targetY, this.targetTargetY, alpha);
      this.targetZ = lerp(this.targetZ, this.targetTargetZ, alpha);
      this.roll = lerp(this.roll, this.targetRoll, alpha);
      this.fov = lerp(this.fov, this.targetFov, alpha);
    }

    if (camera) {
      const safeTime = Number.isFinite(timeSeconds) ? timeSeconds : 0;
      const breathAmp = activeBreathing && this.autoTour ? 1 : 0;

      // Subtle living handheld/cinema-lens breathing so the camera never feels robotic or frozen.
      const renderYaw = this.yaw + Math.sin(safeTime * 0.45) * 0.042 * breathAmp;
      const renderPitch = clamp(
        this.pitch + Math.cos(safeTime * 0.36) * 0.022 * breathAmp,
        CAMERA_BOUNDS.minPitch,
        CAMERA_BOUNDS.maxPitch,
      );
      const renderDistance = this.distance + Math.sin(safeTime * 0.28) * 0.07 * breathAmp;
      const renderTx = this.targetX + Math.sin(safeTime * 0.39) * 0.025 * breathAmp;
      const renderTy = this.targetY + Math.sin(safeTime * 0.52) * 0.032 * breathAmp;
      const renderTz = this.targetZ + Math.cos(safeTime * 0.41) * 0.02 * breathAmp;
      const renderRoll = this.roll + Math.sin(safeTime * 0.33) * 0.015 * breathAmp;

      const cosPitch = Math.cos(renderPitch);
      const x = renderTx + renderDistance * cosPitch * Math.sin(renderYaw);
      const y = renderTy + renderDistance * Math.sin(renderPitch);
      const z = renderTz + renderDistance * cosPitch * Math.cos(renderYaw);

      if (camera.up) {
        if (Math.abs(renderRoll) > 1e-5) {
          // Rotate world-up slightly around the camera view axis for subtle cinema horizon banking.
          const fx = renderTx - x;
          const fy = renderTy - y;
          const fz = renderTz - z;
          const fLen = Math.hypot(fx, fy, fz) || 1;
          const nx = fx / fLen;
          const ny = fy / fLen;
          const nz = fz / fLen;

          const rx = -nz;
          const rz = nx;
          const rLen = Math.hypot(rx, rz) || 1;
          const rightX = rx / rLen;
          const rightZ = rz / rLen;

          // trueUp = right x forward (world-aligned camera up before roll)
          const upX = -rightZ * ny;
          const upY = rightZ * nx - rightX * nz;
          const upZ = rightX * ny;
          const cosR = Math.cos(renderRoll);
          const sinR = Math.sin(renderRoll);

          camera.up.set(
            upX * cosR + rightX * sinR,
            upY * cosR,
            upZ * cosR + rightZ * sinR,
          );
        } else {
          camera.up.set(0, 1, 0);
        }
      }

      if (typeof camera.fov === 'number' && Math.abs(camera.fov - this.fov) > 0.01) {
        camera.fov = this.fov;
        camera.updateProjectionMatrix?.();
      }

      camera.position.set(x, y, z);
      camera.lookAt(renderTx, renderTy, renderTz);
    }

    return this.getState();
  }

  isSettled(): boolean {
    return (
      Math.abs(this.yaw - this.targetYaw) < SETTLED_EPSILON &&
      Math.abs(this.pitch - this.targetPitch) < SETTLED_EPSILON &&
      Math.abs(this.distance - this.targetDistance) < SETTLED_EPSILON &&
      Math.abs(this.targetX - this.targetTargetX) < SETTLED_EPSILON &&
      Math.abs(this.targetY - this.targetTargetY) < SETTLED_EPSILON &&
      Math.abs(this.targetZ - this.targetTargetZ) < SETTLED_EPSILON &&
      Math.abs(this.roll - this.targetRoll) < SETTLED_EPSILON &&
      Math.abs(this.fov - this.targetFov) < 1e-2
    );
  }

  getState(): CameraRigState {
    return {
      yaw: this.yaw,
      pitch: this.pitch,
      distance: this.distance,
      targetX: this.targetX,
      targetY: this.targetY,
      targetZ: this.targetZ,
      roll: this.roll,
      fov: this.fov,
      autoTour: this.autoTour,
    };
  }
}
