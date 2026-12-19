import * as THREE from 'three';
import {
  detectDeviceTier,
  stepDownTier,
  type TierConfig,
} from '../core/device-tier';
import { clamp } from '../core/math';
import { resolvePalette } from '../flowers/palettes';
import { getFlowerDefinition } from '../flowers/registry';
import {
  normalizeBloomCount,
  type BloomCount,
  type BotanicalPart,
  type FlowerId,
  type InstanceBloomStyle,
  type PetalFontStyle,
  type WordPackId,
} from '../flowers/types';
import { resolvePartWords } from '../flowers/word-packs';
import {
  CAMERA_UNLOCK_PROGRESS,
  CameraRig,
  getPhaseFromProgress,
  getProgressForPhase,
  type AnimationPhase,
} from './camera-rig';
import {
  createBotanicalShaderMaterial,
  getBloomModeForFlower,
  type BotanicalShaderUniforms,
} from './shaders';
import { buildWordAtlas, type UvRect, type WordAtlasData } from './word-atlas';

export const CYCLE_DURATION_SECONDS = 22;
export const SLOW_FRAME_MS = 42;
export const SLOW_FRAME_WINDOW = 45;

const SCENE_BACKGROUND_HEX = '#0B0C0E';
const CAMERA_FOV_DEGREES = 42;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 100;
const MAX_DT_SECONDS = 0.1;
// Ignore stall outliers (tab blur, OS dialogs, sleep/wake) when evaluating sustained slow frames.
const MAX_TRACKED_FRAME_MS = 250;
const ZOOM_STEP = 0.75;
const FALLBACK_UV_RECT: UvRect = { u: 0, v: 0, w: 1, h: 1 };

const BOTANICAL_PARTS: readonly BotanicalPart[] = [
  'center',
  'petal',
  'stem',
  'leaf',
  'wrap',
  'butterfly',
];

const PART_TYPE_INDEX: Readonly<Record<BotanicalPart, number>> = {
  center: 0,
  petal: 1,
  stem: 2,
  leaf: 3,
  wrap: 4,
  butterfly: 5,
};

const BLOOM_STYLE_INDEX: Readonly<Record<InstanceBloomStyle, number>> = {
  fold: 0,
  enclosed: 1,
  radial: 2,
};

const IDENTITY_MATRIX = new THREE.Matrix4().identity();

export interface SceneConfig {
  flowerId: FlowerId;
  paletteId?: string;
  bloomCount?: BloomCount;
  wordPack: WordPackId;
  customWords?: string[];
  petalFont: PetalFontStyle;
  reducedMotion: boolean;
}

export interface FlowerSceneCallbacks {
  onPhaseChange?: (
    phase: AnimationPhase,
    progress: number,
    elapsedSeconds: number,
  ) => void;
  onPlayingChange?: (playing: boolean) => void;
  onTierChange?: (tier: TierConfig) => void;
  onContextError?: (message: string) => void;
  onAutoTourChange?: (enabled: boolean) => void;
}

export interface WebGLRendererLike {
  setPixelRatio(value: number): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
  capabilities?: {
    getMaxAnisotropy?: () => number;
  };
}

export interface FlowerSceneOptions {
  callbacks?: FlowerSceneCallbacks;
  initialTier?: TierConfig;
  rendererFactory?: (
    canvas: HTMLCanvasElement,
    tier: TierConfig,
  ) => WebGLRendererLike;
}

function cloneConfig(config: SceneConfig): SceneConfig {
  return {
    ...config,
    customWords: config.customWords ? [...config.customWords] : undefined,
  };
}

function customWordsEqual(a?: readonly string[], b?: readonly string[]): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) {
    return false;
  }
  for (let i = 0; i < listA.length; i += 1) {
    if (listA[i] !== listB[i]) {
      return false;
    }
  }
  return true;
}

function configRequiresRebuild(prev: SceneConfig, next: SceneConfig): boolean {
  return (
    prev.flowerId !== next.flowerId ||
    prev.paletteId !== next.paletteId ||
    normalizeBloomCount(prev.flowerId, prev.bloomCount) !==
      normalizeBloomCount(next.flowerId, next.bloomCount) ||
    prev.wordPack !== next.wordPack ||
    prev.petalFont !== next.petalFont ||
    !customWordsEqual(prev.customWords, next.customWords)
  );
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createDefaultRenderer(
  canvas: HTMLCanvasElement,
  tier: TierConfig,
): THREE.WebGLRenderer {
  return new THREE.WebGLRenderer({
    canvas,
    antialias: tier.tier !== 'low',
    alpha: false,
    powerPreference: 'high-performance',
  });
}

function getShaderUniforms(
  material: THREE.ShaderMaterial,
): BotanicalShaderUniforms {
  return material.uniforms as unknown as BotanicalShaderUniforms;
}

export class FlowerScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: FlowerSceneCallbacks;
  private readonly renderer: WebGLRendererLike;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraRig: CameraRig;

  private config: SceneConfig;
  private tier: TierConfig;

  private flowerMesh: THREE.InstancedMesh | null = null;
  private flowerGeometry: THREE.InstancedBufferGeometry | null = null;
  private flowerMaterial: THREE.ShaderMaterial | null = null;
  private flowerTexture: THREE.CanvasTexture | null = null;
  private flowerAtlas: WordAtlasData | null = null;

  private dustPoints: THREE.Points | null = null;
  private dustGeometry: THREE.BufferGeometry | null = null;
  private dustMaterial: THREE.PointsMaterial | null = null;

  private rafId: number | null = null;
  private lastTimestamp: number | null = null;
  private timeSeconds = 0;
  private elapsedSeconds: number;
  private progress: number;
  private playing: boolean;
  private lastPhase: AnimationPhase | null = null;
  private lastWidth = 0;
  private lastHeight = 0;
  private hidden = false;
  private contextLost = false;
  private disposed = false;
  private frameDurations: number[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig: SceneConfig,
    options: FlowerSceneOptions = {},
  ) {
    this.canvas = canvas;
    this.callbacks = options.callbacks ?? {};
    this.config = cloneConfig(initialConfig);
    this.tier = options.initialTier ?? detectDeviceTier();

    const factory = options.rendererFactory ?? createDefaultRenderer;
    this.renderer = factory(canvas, this.tier);
    this.renderer.setPixelRatio(this.getEffectiveDpr());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SCENE_BACKGROUND_HEX);

    this.camera = new THREE.PerspectiveCamera(
      CAMERA_FOV_DEGREES,
      1,
      CAMERA_NEAR,
      CAMERA_FAR,
    );
    this.cameraRig = new CameraRig(!this.config.reducedMotion);

    this.playing = !this.config.reducedMotion;
    this.progress = this.config.reducedMotion ? 1 : 0;
    this.elapsedSeconds = this.progress * CYCLE_DURATION_SECONDS;

    if (this.config.reducedMotion) {
      this.cameraRig.snapToDefault();
    }

    this.hidden =
      typeof document !== 'undefined' && document.hidden === true;

    this.rebuildFlower();
    this.rebuildDust();

    if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
      this.applyResize(canvas.clientWidth, canvas.clientHeight);
    }

    this.bindEvents();
    this.applyUniformsAndCamera(0);
    this.renderFrame();
    this.notifyPhaseChange(true);

    if (this.shouldContinueLoop()) {
      this.ensureLoop();
    }
  }

  resize(width: number, height: number): void {
    if (
      this.disposed ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0
    ) {
      return;
    }

    this.applyResize(width, height);
    if (!this.contextLost) {
      this.renderFrame();
    }
  }

  updateConfig(next: SceneConfig): void {
    if (this.disposed) {
      return;
    }

    const nextConfig = cloneConfig(next);
    const flowerChanged = this.config.flowerId !== nextConfig.flowerId;
    const needsRebuild = configRequiresRebuild(this.config, nextConfig);
    const reducedChanged =
      this.config.reducedMotion !== nextConfig.reducedMotion;
    const prevPlaying = this.playing;
    const prevAutoTour = this.cameraRig.getState().autoTour;
    this.config = nextConfig;

    if (needsRebuild && !this.contextLost) {
      this.rebuildFlower();
    }

    if (this.flowerMaterial) {
      getShaderUniforms(this.flowerMaterial).uReducedMotion.value = this.config
        .reducedMotion
        ? 1
        : 0;
    }

    if (reducedChanged && this.config.reducedMotion) {
      this.playing = false;
      this.progress = 1;
      this.elapsedSeconds = CYCLE_DURATION_SECONDS;
      this.cameraRig.snapToDefault();
      this.stopLoop();
      this.notifyPhaseChange(true);
      if (prevPlaying !== this.playing) {
        this.callbacks.onPlayingChange?.(false);
      }
      this.syncAutoTour(prevAutoTour);
    } else if (flowerChanged && !this.config.reducedMotion) {
      this.frameDurations = [];
      this.lastTimestamp = null;
      this.elapsedSeconds = 0;
      this.progress = 0;
      this.playing = true;
      this.cameraRig.snapToTourStart();
      this.notifyPhaseChange(true);
      if (prevPlaying !== this.playing) {
        this.callbacks.onPlayingChange?.(true);
      }
      this.syncAutoTour(prevAutoTour);
    }

    this.applyUniformsAndCamera(0);
    if (this.disposed || this.contextLost) {
      return;
    }
    this.renderFrame();

    if (this.shouldContinueLoop()) {
      this.ensureLoop();
    }
  }

  setPlaying(playing: boolean): void {
    if (this.disposed) {
      return;
    }

    const prevPlaying = this.playing;
    this.playing = playing && !this.config.reducedMotion;
    if (this.playing) {
      this.lastTimestamp = null;
      this.ensureLoop();
    } else if (!this.cameraRig.isSettled()) {
      this.ensureLoop();
    } else {
      this.stopLoop();
    }

    if (this.config.reducedMotion || prevPlaying !== this.playing) {
      this.callbacks.onPlayingChange?.(this.playing);
    }
  }

  isPlaying(): boolean {
    return this.playing;
  }

  isCameraLocked(): boolean {
    return !this.config.reducedMotion && this.progress < CAMERA_UNLOCK_PROGRESS;
  }

  replay(): void {
    if (this.disposed) {
      return;
    }

    const prevPlaying = this.playing;
    const prevAutoTour = this.cameraRig.getState().autoTour;
    this.frameDurations = [];
    this.lastTimestamp = null;

    if (this.config.reducedMotion) {
      this.progress = 1;
      this.elapsedSeconds = CYCLE_DURATION_SECONDS;
      this.playing = false;
      this.cameraRig.snapToDefault();
      this.stopLoop();
    } else {
      this.elapsedSeconds = 0;
      this.progress = 0;
      this.playing = true;
      this.cameraRig.snapToTourStart();
    }

    this.applyUniformsAndCamera(0);
    if (!this.contextLost) {
      this.renderFrame();
    }
    this.notifyPhaseChange(true);
    if (this.config.reducedMotion) {
      this.callbacks.onPlayingChange?.(false);
    } else if (prevPlaying !== this.playing) {
      this.callbacks.onPlayingChange?.(this.playing);
    }
    this.syncAutoTour(prevAutoTour);

    if (this.shouldContinueLoop()) {
      this.ensureLoop();
    }
  }

  seekPhase(phase: AnimationPhase): void {
    if (this.disposed) {
      return;
    }

    const prevAutoTour = this.cameraRig.getState().autoTour;
    this.progress = clamp(getProgressForPhase(phase), 0, 1);
    this.elapsedSeconds = this.progress * CYCLE_DURATION_SECONDS;
    if (this.isCameraLocked()) {
      this.cameraRig.setAutoTour(true);
      this.syncAutoTour(prevAutoTour);
    }
    this.applyUniformsAndCamera(0);
    if (!this.contextLost) {
      this.renderFrame();
    }
    this.notifyPhaseChange(true);

    if (this.shouldContinueLoop()) {
      this.ensureLoop();
    }
  }

  setAutoTour(enabled: boolean): void {
    if (this.disposed) {
      return;
    }

    if (this.isCameraLocked() && !enabled) {
      return;
    }

    const prev = this.cameraRig.getState().autoTour;
    if (this.config.reducedMotion) {
      this.cameraRig.setAutoTour(false);
      this.callbacks.onAutoTourChange?.(false);
    } else {
      this.cameraRig.setAutoTour(enabled);
      this.syncAutoTour(prev);
    }

    if (this.shouldContinueLoop()) {
      this.ensureLoop();
    }
  }

  orbitBy(deltaYaw: number, deltaPitch: number): void {
    if (this.disposed || this.isCameraLocked()) {
      return;
    }

    const prev = this.cameraRig.getState().autoTour;
    this.cameraRig.orbitBy(deltaYaw, deltaPitch);
    this.syncAutoTour(prev);
    this.ensureLoop();
  }

  zoomBy(deltaDistance: number): void {
    if (this.disposed || this.isCameraLocked()) {
      return;
    }

    const prev = this.cameraRig.getState().autoTour;
    this.cameraRig.zoomBy(deltaDistance);
    this.syncAutoTour(prev);
    this.ensureLoop();
  }

  zoomIn(): void {
    this.zoomBy(-ZOOM_STEP);
  }

  zoomOut(): void {
    this.zoomBy(ZOOM_STEP);
  }

  resetView(): void {
    if (this.disposed || this.isCameraLocked()) {
      return;
    }

    const prev = this.cameraRig.getState().autoTour;
    this.cameraRig.reset();
    this.syncAutoTour(prev);
    this.ensureLoop();
  }

  getTier(): TierConfig {
    return { ...this.tier };
  }

  captureCanvasDataUrl(): string | null {
    if (this.disposed || this.contextLost) {
      return null;
    }

    try {
      this.applyUniformsAndCamera(0);
      this.renderFrame();
      return this.canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  recordFrameDuration(frameMs: number): void {
    this.trackFrameDuration(frameMs, true);
  }

  private trackFrameDuration(
    frameMs: number,
    renderAfterRebuild: boolean,
  ): void {
    if (
      this.disposed ||
      !this.playing ||
      this.config.reducedMotion ||
      !Number.isFinite(frameMs) ||
      frameMs < 0 ||
      frameMs > MAX_TRACKED_FRAME_MS
    ) {
      return;
    }

    this.frameDurations.push(frameMs);
    if (this.frameDurations.length > SLOW_FRAME_WINDOW) {
      this.frameDurations.shift();
    }

    if (this.frameDurations.length < SLOW_FRAME_WINDOW) {
      return;
    }

    let sum = 0;
    for (let i = 0; i < this.frameDurations.length; i += 1) {
      sum += this.frameDurations[i];
    }
    const average = sum / this.frameDurations.length;
    if (average <= SLOW_FRAME_MS) {
      return;
    }

    this.frameDurations = [];
    const nextTier = stepDownTier(this.tier.tier, this.getRawDpr());
    if (!nextTier) {
      return;
    }

    this.tier = nextTier;
    if (!this.contextLost) {
      this.renderer.setPixelRatio(this.getEffectiveDpr());
      if (this.lastWidth > 0 && this.lastHeight > 0) {
        this.renderer.setSize(this.lastWidth, this.lastHeight, false);
      }

      this.rebuildFlower();
      this.rebuildDust();
      this.applyUniformsAndCamera(0);
      if (renderAfterRebuild) {
        this.renderFrame();
      }
    }
    this.callbacks.onTierChange?.({ ...nextTier });
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stopLoop();
    this.unbindEvents();
    this.disposeFlower();
    this.disposeDust();
    this.renderer.dispose();
  }

  private getRawDpr(): number {
    if (typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)) {
      return Math.max(1, window.devicePixelRatio);
    }
    return 1;
  }

  private getEffectiveDpr(): number {
    return Math.min(this.getRawDpr(), this.tier.dprCap);
  }

  private applyResize(width: number, height: number): void {
    this.lastWidth = width;
    this.lastHeight = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.getEffectiveDpr());
    this.renderer.setSize(width, height, false);
  }

  private bindEvents(): void {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
    );
  }

  private unbindEvents(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener(
        'visibilitychange',
        this.handleVisibilityChange,
      );
    }
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
    );
  }

  private readonly handleVisibilityChange = (): void => {
    this.hidden =
      typeof document !== 'undefined' && document.hidden === true;
    if (this.hidden) {
      this.stopLoop();
      return;
    }
    this.lastTimestamp = null;
    if (this.shouldContinueLoop()) {
      this.ensureLoop();
    }
  };

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.stopLoop();
    this.callbacks.onContextError?.(
      'WebGL rendering context was lost. Please reload or wait for recovery.',
    );
  };

  private readonly handleContextRestored = (): void => {
    if (this.disposed) {
      return;
    }
    this.contextLost = false;
    if (this.lastWidth > 0 && this.lastHeight > 0) {
      this.applyResize(this.lastWidth, this.lastHeight);
    }
    this.rebuildFlower();
    this.rebuildDust();
    this.applyUniformsAndCamera(0);
    this.renderFrame();
    if (this.shouldContinueLoop()) {
      this.ensureLoop();
    }
  };

  private readonly handleFrame = (timestamp: number): void => {
    this.rafId = null;
    if (this.disposed || this.hidden || this.contextLost) {
      return;
    }

    const rawFrameMs =
      this.lastTimestamp === null ? null : Math.max(0, timestamp - this.lastTimestamp);
    this.lastTimestamp = timestamp;

    const dtSeconds =
      rawFrameMs === null ? 0 : clamp(rawFrameMs / 1000, 0, MAX_DT_SECONDS);

    if (rawFrameMs !== null && this.playing && !this.config.reducedMotion) {
      this.trackFrameDuration(rawFrameMs, false);
      if (this.disposed || this.hidden || this.contextLost) {
        return;
      }
    }

    if (this.playing && !this.config.reducedMotion) {
      this.timeSeconds += dtSeconds;
      this.elapsedSeconds = Math.min(
        CYCLE_DURATION_SECONDS,
        this.elapsedSeconds + dtSeconds,
      );
      this.progress = clamp(
        this.elapsedSeconds / CYCLE_DURATION_SECONDS,
        0,
        1,
      );
      this.notifyPhaseChange(false);
      if (this.disposed || this.hidden || this.contextLost) {
        return;
      }
    }

    this.applyUniformsAndCamera(dtSeconds);
    this.renderFrame();

    if (this.shouldContinueLoop()) {
      this.ensureLoop();
    } else {
      this.lastTimestamp = null;
    }
  };

  private shouldContinueLoop(): boolean {
    if (this.disposed || this.hidden || this.contextLost) {
      return false;
    }
    if (this.playing && !this.config.reducedMotion) {
      return true;
    }
    return !this.cameraRig.isSettled();
  }

  private ensureLoop(): void {
    if (
      this.disposed ||
      this.hidden ||
      this.contextLost ||
      this.rafId !== null
    ) {
      return;
    }
    this.rafId = requestAnimationFrame(this.handleFrame);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastTimestamp = null;
  }

  private syncAutoTour(previousValue: boolean): void {
    const nextValue = this.cameraRig.getState().autoTour;
    if (previousValue !== nextValue) {
      this.callbacks.onAutoTourChange?.(nextValue);
    }
  }

  private notifyPhaseChange(force: boolean): void {
    const phase = getPhaseFromProgress(this.progress);
    if (!force && phase === this.lastPhase) {
      return;
    }
    this.lastPhase = phase;
    this.callbacks.onPhaseChange?.(phase, this.progress, this.elapsedSeconds);
  }

  private applyUniformsAndCamera(dtSeconds: number): void {
    if (this.flowerMaterial) {
      const uniforms = getShaderUniforms(this.flowerMaterial);
      uniforms.uTime.value = this.timeSeconds;
      uniforms.uPhaseProgress.value = this.progress;
      uniforms.uReducedMotion.value = this.config.reducedMotion ? 1 : 0;
      uniforms.uQuadScale.value = this.tier.quadScale;
    }

    if (this.dustPoints && !this.config.reducedMotion) {
      this.dustPoints.rotation.y = this.timeSeconds * 0.03;
    }

    const activeBreathing = this.playing && !this.config.reducedMotion;
    this.cameraRig.update(
      dtSeconds,
      this.progress,
      this.camera,
      this.timeSeconds,
      activeBreathing,
    );
  }

  private renderFrame(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private rebuildFlower(): void {
    this.disposeFlower();

    const flower = getFlowerDefinition(this.config.flowerId);
    const palette = resolvePalette(flower.id, this.config.paletteId);

    const partWords = {} as Record<BotanicalPart, string[]>;
    const combinedWords: string[] = [];
    for (const part of BOTANICAL_PARTS) {
      const tokens = resolvePartWords(
        flower,
        part,
        this.config.wordPack,
        this.config.customWords,
      );
      partWords[part] = tokens;
      for (const word of tokens) {
        combinedWords.push(word);
      }
    }

    const atlas = buildWordAtlas(
      combinedWords,
      this.config.petalFont,
      this.tier.atlasSize,
    );
    const firstRect = atlas.rects.values().next().value ?? FALLBACK_UV_RECT;

    const resolvedBloomCount = normalizeBloomCount(
      flower.id,
      this.config.bloomCount,
    );
    const specs = flower.generatePoints(
      this.tier.maxInstances,
      palette,
      resolvedBloomCount,
    );
    const count = Math.min(specs.length, this.tier.maxInstances);

    const startPositions = new Float32Array(count * 3);
    const targetPositions = new Float32Array(count * 3);
    const orientations = new Float32Array(count * 4);
    const uvRects = new Float32Array(count * 4);
    const colors = new Float32Array(count * 3);
    const metas = new Float32Array(count * 4);
    const bloomPivots = new Float32Array(count * 4);
    const bloomAxes = new Float32Array(count * 4);
    const defaultBloomMode = getBloomModeForFlower(flower.id, resolvedBloomCount);

    for (let i = 0; i < count; i += 1) {
      const spec = specs[i];
      const o3 = i * 3;
      const o4 = i * 4;

      startPositions[o3] = spec.startPos[0];
      startPositions[o3 + 1] = spec.startPos[1];
      startPositions[o3 + 2] = spec.startPos[2];

      targetPositions[o3] = spec.targetPos[0];
      targetPositions[o3 + 1] = spec.targetPos[1];
      targetPositions[o3 + 2] = spec.targetPos[2];

      orientations[o4] = spec.orient[0];
      orientations[o4 + 1] = spec.orient[1];
      orientations[o4 + 2] = spec.orient[2];
      orientations[o4 + 3] = spec.orient[3];

      const tokens = partWords[spec.part];
      const safeTokenHint = Number.isFinite(spec.tokenIndexHint)
        ? Math.abs(Math.floor(spec.tokenIndexHint))
        : 0;
      const rawToken =
        tokens.length > 0 ? tokens[safeTokenHint % tokens.length] : '';
      const rect = atlas.rects.get(rawToken.trim()) ?? firstRect;
      uvRects[o4] = rect.u;
      uvRects[o4 + 1] = rect.v;
      uvRects[o4 + 2] = rect.w;
      uvRects[o4 + 3] = rect.h;

      // WordInstanceSpec colors are authored in [0, 255]; normalize for GLSL.
      colors[o3] = clamp(spec.color[0] / 255, 0, 1);
      colors[o3 + 1] = clamp(spec.color[1] / 255, 0, 1);
      colors[o3 + 2] = clamp(spec.color[2] / 255, 0, 1);

      metas[o4] = PART_TYPE_INDEX[spec.part];
      metas[o4 + 1] = clamp(spec.bloomDelay, 0, 1);
      metas[o4 + 2] = spec.swayWeight;
      metas[o4 + 3] = spec.scale;

      const pivot = spec.bloomPivot;
      bloomPivots[o4] = pivot ? pivot[0] : 0;
      bloomPivots[o4 + 1] = pivot ? pivot[1] : 0.76;
      bloomPivots[o4 + 2] = pivot ? pivot[2] : 0;
      bloomPivots[o4 + 3] =
        spec.bloomScale && Number.isFinite(spec.bloomScale) && spec.bloomScale > 0
          ? spec.bloomScale
          : 1;

      const axis = spec.bloomAxis;
      bloomAxes[o4] = axis ? axis[0] : 0;
      bloomAxes[o4 + 1] = axis ? axis[1] : 1;
      bloomAxes[o4 + 2] = axis ? axis[2] : 0;
      bloomAxes[o4 + 3] = spec.bloomStyle
        ? BLOOM_STYLE_INDEX[spec.bloomStyle]
        : defaultBloomMode;
    }

    const basePlane = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    const index = basePlane.getIndex();
    if (index) {
      geometry.setIndex(index.clone());
    }
    const positionAttr = basePlane.getAttribute('position');
    if (positionAttr) {
      geometry.setAttribute('position', positionAttr.clone());
    }
    const uvAttr = basePlane.getAttribute('uv');
    if (uvAttr) {
      geometry.setAttribute('uv', uvAttr.clone());
    }
    basePlane.dispose();

    geometry.instanceCount = count;
    geometry.setAttribute(
      'aStartPos',
      new THREE.InstancedBufferAttribute(startPositions, 3),
    );
    geometry.setAttribute(
      'aTargetPos',
      new THREE.InstancedBufferAttribute(targetPositions, 3),
    );
    geometry.setAttribute(
      'aOrient',
      new THREE.InstancedBufferAttribute(orientations, 4),
    );
    geometry.setAttribute(
      'aUvRect',
      new THREE.InstancedBufferAttribute(uvRects, 4),
    );
    geometry.setAttribute(
      'aColor',
      new THREE.InstancedBufferAttribute(colors, 3),
    );
    geometry.setAttribute(
      'aMeta',
      new THREE.InstancedBufferAttribute(metas, 4),
    );
    geometry.setAttribute(
      'aBloomPivot',
      new THREE.InstancedBufferAttribute(bloomPivots, 4),
    );
    geometry.setAttribute(
      'aBloomAxis',
      new THREE.InstancedBufferAttribute(bloomAxes, 4),
    );

    const texture = new THREE.CanvasTexture(atlas.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const maxAnisotropy = this.renderer.capabilities?.getMaxAnisotropy?.() ?? 1;
    texture.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
    texture.needsUpdate = true;

    const material = createBotanicalShaderMaterial(
      texture,
      this.config.reducedMotion,
      this.tier.quadScale,
      defaultBloomMode,
    );
    const uniforms = getShaderUniforms(material);
    uniforms.uTime.value = this.timeSeconds;
    uniforms.uPhaseProgress.value = this.progress;
    uniforms.uReducedMotion.value = this.config.reducedMotion ? 1 : 0;

    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    for (let i = 0; i < count; i += 1) {
      mesh.setMatrixAt(i, IDENTITY_MATRIX);
    }
    mesh.instanceMatrix.needsUpdate = true;

    this.flowerAtlas = atlas;
    this.flowerTexture = texture;
    this.flowerMaterial = material;
    this.flowerGeometry = geometry;
    this.flowerMesh = mesh;
    this.scene.add(mesh);
  }

  private disposeFlower(): void {
    if (this.flowerMesh) {
      this.scene.remove(this.flowerMesh);
      this.flowerMesh.dispose();
      this.flowerMesh = null;
    }
    if (this.flowerGeometry) {
      this.flowerGeometry.dispose();
      this.flowerGeometry = null;
    }
    if (this.flowerMaterial) {
      this.flowerMaterial.dispose();
      this.flowerMaterial = null;
    }
    if (this.flowerTexture) {
      this.flowerTexture.dispose();
      this.flowerTexture = null;
    }
    if (this.flowerAtlas) {
      this.flowerAtlas.dispose();
      this.flowerAtlas = null;
    }
  }

  private rebuildDust(): void {
    this.disposeDust();

    const dustCount = this.tier.dustCount;
    if (dustCount <= 0) {
      return;
    }

    const rng = createSeededRandom(0x5f3759df);
    const positions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i += 1) {
      const o3 = i * 3;
      const radius = 1.6 + rng() * 5.2;
      const theta = rng() * Math.PI * 2;
      const y = (rng() - 0.5) * 6.0;
      positions[o3] = Math.cos(theta) * radius;
      positions[o3 + 1] = y;
      positions[o3 + 2] = Math.sin(theta) * radius;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const material = new THREE.PointsMaterial({
      color: '#F4E3B2',
      size: 0.032,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;

    this.dustGeometry = geometry;
    this.dustMaterial = material;
    this.dustPoints = points;
    this.scene.add(points);
  }

  private disposeDust(): void {
    if (this.dustPoints) {
      this.scene.remove(this.dustPoints);
      this.dustPoints = null;
    }
    if (this.dustGeometry) {
      this.dustGeometry.dispose();
      this.dustGeometry = null;
    }
    if (this.dustMaterial) {
      this.dustMaterial.dispose();
      this.dustMaterial = null;
    }
  }
}
