import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { TierConfig } from '../core/device-tier';
import * as registry from '../flowers/registry';
import { getProgressForPhase } from './camera-rig';
import {
  CYCLE_DURATION_SECONDS,
  FlowerScene,
  SLOW_FRAME_MS,
  SLOW_FRAME_WINDOW,
  type SceneConfig,
  type WebGLRendererLike,
} from './flower-scene';

interface MockRendererBundle {
  renderer: WebGLRendererLike;
  render: ReturnType<typeof vi.fn>;
  setPixelRatio: ReturnType<typeof vi.fn>;
  setSize: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
  getLastScene: () => THREE.Scene | null;
  getLastCamera: () => THREE.Camera | null;
}

function createMockRenderer(): MockRendererBundle {
  let lastScene: THREE.Scene | null = null;
  let lastCamera: THREE.Camera | null = null;

  const render = vi.fn((scene: THREE.Scene, camera: THREE.Camera) => {
    lastScene = scene;
    lastCamera = camera;
  });
  const setPixelRatio = vi.fn();
  const setSize = vi.fn();
  const dispose = vi.fn();

  const renderer: WebGLRendererLike = {
    render,
    setPixelRatio,
    setSize,
    dispose,
    capabilities: {
      getMaxAnisotropy: () => 8,
    },
  };

  return {
    renderer,
    render,
    setPixelRatio,
    setSize,
    dispose,
    getLastScene: () => lastScene,
    getLastCamera: () => lastCamera,
  };
}

function createMockCanvasContext2D(): CanvasRenderingContext2D {
  const ctx = {
    font: '16px sans-serif',
    fillStyle: '#FFFFFF',
    textAlign: 'center',
    textBaseline: 'middle',
    shadowColor: 'transparent',
    shadowBlur: 0,
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
    fillText: vi.fn(),
  };
  return ctx as unknown as CanvasRenderingContext2D;
}

function makeTier(overrides: Partial<TierConfig> = {}): TierConfig {
  return {
    tier: 'medium',
    maxInstances: 320,
    dustCount: 40,
    dprCap: 1.5,
    quadScale: 1.35,
    atlasSize: 256,
    ...overrides,
  };
}

function makeConfig(overrides: Partial<SceneConfig> = {}): SceneConfig {
  return {
    flowerId: 'sunflower',
    wordPack: 'botanical',
    petalFont: 'serif',
    reducedMotion: false,
    ...overrides,
  };
}

describe('engine/flower-scene', () => {
  let rafQueue: Map<number, FrameRequestCallback>;
  let nextRafId: number;
  let cancelRafSpy: ReturnType<typeof vi.fn>;
  let requestRafSpy: ReturnType<typeof vi.fn>;
  let mockNow: number;
  let originalHidden: PropertyDescriptor | undefined;

  function setDocumentHidden(hidden: boolean): void {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    });
  }

  function flushRaf(stepMs = 16): void {
    const callbacks = Array.from(rafQueue.entries());
    rafQueue.clear();
    mockNow += stepMs;
    for (const [, cb] of callbacks) {
      cb(mockNow);
    }
  }

  beforeEach(() => {
    rafQueue = new Map();
    nextRafId = 1;
    mockNow = 1000;
    originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
    setDocumentHidden(false);

    requestRafSpy = vi.fn((cb: FrameRequestCallback) => {
      const id = nextRafId;
      nextRafId += 1;
      rafQueue.set(id, cb);
      return id;
    });
    cancelRafSpy = vi.fn((id: number) => {
      rafQueue.delete(id);
    });

    vi.stubGlobal('requestAnimationFrame', requestRafSpy);
    vi.stubGlobal('cancelAnimationFrame', cancelRafSpy);
    vi.spyOn(performance, 'now').mockImplementation(() => mockNow);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() =>
      createMockCanvasContext2D(),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,stub',
    );
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      value: 2,
    });
  });

  afterEach(() => {
    if (originalHidden) {
      Object.defineProperty(document, 'hidden', originalHidden);
    } else {
      Reflect.deleteProperty(document, 'hidden');
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('initializes one InstancedMesh respecting tier budget, normalized attributes, and reducedMotion static render', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const tier = makeTier({ tier: 'high', maxInstances: 240, dustCount: 24, dprCap: 2 });
    const onPhaseChange = vi.fn();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: true }), {
      initialTier: tier,
      rendererFactory: () => mock.renderer,
      callbacks: { onPhaseChange },
    });

    expect(mock.render).toHaveBeenCalledTimes(1);
    expect(requestRafSpy).not.toHaveBeenCalled();

    const threeScene = mock.getLastScene();
    expect(threeScene).not.toBeNull();
    expect((threeScene?.background as THREE.Color).getHexString()).toBe('0b0c0e');

    const instancedMeshes =
      threeScene?.children.filter((obj) => obj instanceof THREE.InstancedMesh) ?? [];
    expect(instancedMeshes).toHaveLength(1);

    const mesh = instancedMeshes[0] as THREE.InstancedMesh;
    expect(mesh.count).toBeGreaterThan(0);
    expect(mesh.count).toBeLessThanOrEqual(tier.maxInstances);
    expect(mesh.geometry).toBeInstanceOf(THREE.InstancedBufferGeometry);
    expect(mesh.material).toBeInstanceOf(THREE.ShaderMaterial);

    const material = mesh.material as THREE.ShaderMaterial;
    expect(material.uniforms.uReducedMotion.value).toBe(1);
    expect(material.uniforms.uPhaseProgress.value).toBe(1);
    expect(material.uniforms.uAtlas.value).toBeInstanceOf(THREE.CanvasTexture);
    expect((material.uniforms.uAtlas.value as THREE.CanvasTexture).colorSpace).toBe(
      THREE.SRGBColorSpace,
    );
    expect((material.uniforms.uAtlas.value as THREE.CanvasTexture).anisotropy).toBe(4);

    // Every instanceMatrix should be identity since the vertex shader positions quads directly.
    const identity = new THREE.Matrix4().identity().elements;
    const sampleMatrix = new THREE.Matrix4();
    mesh.getMatrixAt(0, sampleMatrix);
    expect(Array.from(sampleMatrix.elements)).toEqual(Array.from(identity));

    const colorAttr = mesh.geometry.getAttribute('aColor') as THREE.InstancedBufferAttribute;
    expect(colorAttr).toBeDefined();
    for (let i = 0; i < colorAttr.array.length; i += 1) {
      const value = colorAttr.array[i];
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }

    const metaAttr = mesh.geometry.getAttribute('aMeta') as THREE.InstancedBufferAttribute;
    expect(metaAttr).toBeDefined();
    for (let i = 0; i < mesh.count; i += 1) {
      const partType = metaAttr.getX(i);
      expect(partType).toBeGreaterThanOrEqual(0);
      expect(partType).toBeLessThanOrEqual(5);
    }

    expect(onPhaseChange).toHaveBeenCalledWith('quote', 1, CYCLE_DURATION_SECONDS);
    expect(scene.isPlaying()).toBe(false);

    scene.dispose();
  });

  it('disposes previous InstancedBufferGeometry, ShaderMaterial, and CanvasTexture when switching flowers', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();

    const scene = new FlowerScene(canvas, makeConfig({ flowerId: 'sunflower' }), {
      initialTier: makeTier({ maxInstances: 200 }),
      rendererFactory: () => mock.renderer,
    });

    const threeScene = mock.getLastScene()!;
    const firstMesh = threeScene.children.find(
      (obj) => obj instanceof THREE.InstancedMesh,
    ) as THREE.InstancedMesh;
    const firstGeometry = firstMesh.geometry as THREE.InstancedBufferGeometry;
    const firstMaterial = firstMesh.material as THREE.ShaderMaterial;
    const firstTexture = firstMaterial.uniforms.uAtlas.value as THREE.CanvasTexture;

    const geomDisposeSpy = vi.spyOn(firstGeometry, 'dispose');
    const matDisposeSpy = vi.spyOn(firstMaterial, 'dispose');
    const texDisposeSpy = vi.spyOn(firstTexture, 'dispose');

    scene.updateConfig(makeConfig({ flowerId: 'bouquet' }));

    expect(geomDisposeSpy).toHaveBeenCalledTimes(1);
    expect(matDisposeSpy).toHaveBeenCalledTimes(1);
    expect(texDisposeSpy).toHaveBeenCalledTimes(1);

    const nextMesh = threeScene.children.find(
      (obj) => obj instanceof THREE.InstancedMesh,
    ) as THREE.InstancedMesh;
    expect(nextMesh).not.toBe(firstMesh);
    expect(nextMesh.geometry).not.toBe(firstGeometry);

    // Bouquet includes butterfly (5) and wrap (4) parts encoded in aMeta.x.
    const metaAttr = nextMesh.geometry.getAttribute('aMeta') as THREE.InstancedBufferAttribute;
    const partTypes = new Set<number>();
    for (let i = 0; i < nextMesh.count; i += 1) {
      partTypes.add(metaAttr.getX(i));
    }
    expect(partTypes.has(4)).toBe(true);
    expect(partTypes.has(5)).toBe(true);

    scene.dispose();
  });

  it('cancels rAF, removes DOM listeners, and disposes all GPU resources and renderer on dispose()', () => {
    const canvas = document.createElement('canvas');
    const canvasRemoveSpy = vi.spyOn(canvas, 'removeEventListener');
    const docRemoveSpy = vi.spyOn(document, 'removeEventListener');
    const mock = createMockRenderer();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: false }), {
      initialTier: makeTier({ maxInstances: 180, dustCount: 30 }),
      rendererFactory: () => mock.renderer,
    });

    const threeScene = mock.getLastScene()!;
    const mesh = threeScene.children.find(
      (obj) => obj instanceof THREE.InstancedMesh,
    ) as THREE.InstancedMesh;
    const points = threeScene.children.find(
      (obj) => obj instanceof THREE.Points,
    ) as THREE.Points;

    const meshGeomSpy = vi.spyOn(mesh.geometry, 'dispose');
    const meshMatSpy = vi.spyOn(mesh.material as THREE.ShaderMaterial, 'dispose');
    const meshTexSpy = vi.spyOn(
      (mesh.material as THREE.ShaderMaterial).uniforms.uAtlas.value as THREE.CanvasTexture,
      'dispose',
    );
    const dustGeomSpy = vi.spyOn(points.geometry, 'dispose');
    const dustMatSpy = vi.spyOn(points.material as THREE.PointsMaterial, 'dispose');

    expect(rafQueue.size).toBe(1);
    const pendingRafId = Array.from(rafQueue.keys())[0];

    scene.dispose();
    // Second dispose call should be a safe no-op.
    scene.dispose();

    expect(cancelRafSpy).toHaveBeenCalledWith(pendingRafId);
    expect(docRemoveSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(canvasRemoveSpy).toHaveBeenCalledWith('webglcontextlost', expect.any(Function));
    expect(canvasRemoveSpy).toHaveBeenCalledWith('webglcontextrestored', expect.any(Function));
    expect(meshGeomSpy).toHaveBeenCalledTimes(1);
    expect(meshMatSpy).toHaveBeenCalledTimes(1);
    expect(meshTexSpy).toHaveBeenCalledTimes(1);
    expect(dustGeomSpy).toHaveBeenCalledTimes(1);
    expect(dustMatSpy).toHaveBeenCalledTimes(1);
    expect(mock.dispose).toHaveBeenCalledTimes(1);
  });

  it('guards resize(0, 0) against NaN camera aspect and caps pixel ratio on valid resize', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: true }), {
      initialTier: makeTier({ dprCap: 1.5 }),
      rendererFactory: () => mock.renderer,
    });

    const camera = mock.getLastCamera() as THREE.PerspectiveCamera;
    expect(() => scene.resize(0, 0)).not.toThrow();
    expect(() => scene.resize(-100, 400)).not.toThrow();
    expect(Number.isNaN(camera.aspect)).toBe(false);
    expect(camera.aspect).toBe(1);

    mock.setSize.mockClear();
    mock.setPixelRatio.mockClear();

    scene.resize(800, 400);
    expect(camera.aspect).toBe(2);
    expect(mock.setPixelRatio).toHaveBeenCalledWith(1.5);
    expect(mock.setSize).toHaveBeenCalledWith(800, 400, false);

    scene.dispose();
  });

  it('pauses rAF loop when document becomes hidden and resumes when visible again', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: false }), {
      initialTier: makeTier({ maxInstances: 150 }),
      rendererFactory: () => mock.renderer,
    });

    expect(rafQueue.size).toBe(1);

    setDocumentHidden(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(cancelRafSpy).toHaveBeenCalled();
    expect(rafQueue.size).toBe(0);

    setDocumentHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(rafQueue.size).toBe(1);

    scene.dispose();
  });

  it('locks camera orbit/zoom during build and unlocks once bloom completes (quote phase)', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const onAutoTourChange = vi.fn();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: false }), {
      initialTier: makeTier({ maxInstances: 120 }),
      rendererFactory: () => mock.renderer,
      callbacks: { onAutoTourChange },
    });

    // During initial stem build (progress < 0.86), camera stays locked on build POV.
    expect(scene.isCameraLocked()).toBe(true);
    scene.setPlaying(false);
    for (let i = 0; i < 160 && rafQueue.size > 0; i += 1) {
      flushRaf(50);
    }
    expect(rafQueue.size).toBe(0);

    scene.orbitBy(0.25, 0.1);
    scene.zoomBy(-0.8);
    expect(onAutoTourChange).not.toHaveBeenCalledWith(false);
    expect(rafQueue.size).toBe(0);

    // Jumping to quote phase (>= 0.86) unlocks manual orbit and zoom.
    scene.seekPhase('quote');
    expect(scene.isCameraLocked()).toBe(false);
    for (let i = 0; i < 160 && rafQueue.size > 0; i += 1) {
      flushRaf(50);
    }
    expect(rafQueue.size).toBe(0);

    scene.orbitBy(0.25, 0.1);
    expect(onAutoTourChange).toHaveBeenCalledWith(false);
    expect(rafQueue.size).toBe(1);

    scene.dispose();
  });

  it('steps down quality tier after 45 slow frames (> 42ms) during active playback', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const onTierChange = vi.fn();
    const initialTier = makeTier({
      tier: 'high',
      maxInstances: 600,
      dustCount: 40,
      dprCap: 2,
      quadScale: 1,
      atlasSize: 256,
    });

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: false }), {
      initialTier,
      rendererFactory: () => mock.renderer,
      callbacks: { onTierChange },
    });

    for (let i = 0; i < SLOW_FRAME_WINDOW; i += 1) {
      scene.recordFrameDuration(SLOW_FRAME_MS + 10);
    }

    expect(onTierChange).toHaveBeenCalledTimes(1);
    const nextTier = onTierChange.mock.calls[0][0] as TierConfig;
    expect(nextTier.tier).toBe('medium');
    expect(scene.getTier().tier).toBe('medium');
    expect(mock.setPixelRatio).toHaveBeenLastCalledWith(1.5);

    scene.dispose();
  });

  it('calls preventDefault and notifies onContextError on webglcontextlost', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const onContextError = vi.fn();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: false }), {
      initialTier: makeTier({ maxInstances: 120 }),
      rendererFactory: () => mock.renderer,
      callbacks: { onContextError },
    });

    const lostEvent = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lostEvent);

    expect(lostEvent.defaultPrevented).toBe(true);
    expect(onContextError).toHaveBeenCalledTimes(1);
    expect(onContextError.mock.calls[0][0]).toMatch(/webgl/i);
    expect(rafQueue.size).toBe(0);
    expect(scene.captureCanvasDataUrl()).toBeNull();

    scene.dispose();
  });

  it('renders synchronously before captureCanvasDataUrl and handles seekPhase and replay', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const onPhaseChange = vi.fn();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: false }), {
      initialTier: makeTier({ maxInstances: 120 }),
      rendererFactory: () => mock.renderer,
      callbacks: { onPhaseChange },
    });

    scene.seekPhase('bloom');
    const threeScene = mock.getLastScene()!;
    const mesh = threeScene.children.find(
      (obj) => obj instanceof THREE.InstancedMesh,
    ) as THREE.InstancedMesh;
    const mat = mesh.material as THREE.ShaderMaterial;
    expect(mat.uniforms.uPhaseProgress.value).toBeCloseTo(getProgressForPhase('bloom'), 5);

    mock.render.mockClear();
    const dataUrl = scene.captureCanvasDataUrl();
    expect(mock.render).toHaveBeenCalledTimes(1);
    expect(dataUrl).toBe('data:image/png;base64,stub');

    scene.replay();
    expect(scene.isPlaying()).toBe(true);
    expect(mat.uniforms.uPhaseProgress.value).toBe(0);

    scene.dispose();
    expect(scene.captureCanvasDataUrl()).toBeNull();
  });

  it('ignores isolated outlier stall spikes so a single 2000ms frame does not downgrade tier', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const onTierChange = vi.fn();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: false }), {
      initialTier: makeTier({ tier: 'high', maxInstances: 400, dprCap: 2 }),
      rendererFactory: () => mock.renderer,
      callbacks: { onTierChange },
    });

    for (let i = 0; i < SLOW_FRAME_WINDOW - 1; i += 1) {
      scene.recordFrameDuration(16);
    }
    scene.recordFrameDuration(2000);

    expect(onTierChange).not.toHaveBeenCalled();
    expect(scene.getTier().tier).toBe('high');

    // A follow-up normal frame still keeps the average well below 42ms.
    scene.recordFrameDuration(16);
    expect(onTierChange).not.toHaveBeenCalled();
    expect(scene.getTier().tier).toBe('high');

    scene.dispose();
  });

  it('renders only once when tier step-down occurs inside the rAF loop frame', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const onTierChange = vi.fn();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: false }), {
      initialTier: makeTier({ tier: 'high', maxInstances: 400, dprCap: 2 }),
      rendererFactory: () => mock.renderer,
      callbacks: { onTierChange },
    });

    // Establish initial frame timestamp.
    flushRaf(16);
    for (let i = 0; i < SLOW_FRAME_WINDOW - 1; i += 1) {
      flushRaf(SLOW_FRAME_MS + 10);
    }

    mock.render.mockClear();
    flushRaf(SLOW_FRAME_MS + 10);

    expect(onTierChange).toHaveBeenCalledTimes(1);
    expect(mock.render).toHaveBeenCalledTimes(1);

    scene.dispose();
  });

  it('skips WebGL rebuilds while context is lost and applies updated config/tier on restore', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const onTierChange = vi.fn();

    const scene = new FlowerScene(canvas, makeConfig({ flowerId: 'sunflower' }), {
      initialTier: makeTier({ tier: 'high', maxInstances: 240, dprCap: 2 }),
      rendererFactory: () => mock.renderer,
      callbacks: { onTierChange },
    });

    const threeScene = mock.getLastScene()!;
    const initialMesh = threeScene.children.find(
      (obj) => obj instanceof THREE.InstancedMesh,
    ) as THREE.InstancedMesh;
    const geomDisposeSpy = vi.spyOn(initialMesh.geometry, 'dispose');

    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));

    scene.updateConfig(makeConfig({ flowerId: 'rose' }));
    for (let i = 0; i < SLOW_FRAME_WINDOW; i += 1) {
      scene.recordFrameDuration(SLOW_FRAME_MS + 10);
    }

    // Resource rebuilds are deferred while WebGL context is unavailable.
    expect(geomDisposeSpy).not.toHaveBeenCalled();
    expect(onTierChange).toHaveBeenCalledTimes(1);
    expect(scene.getTier().tier).toBe('medium');

    canvas.dispatchEvent(new Event('webglcontextrestored'));

    expect(geomDisposeSpy).toHaveBeenCalledTimes(1);
    const restoredMesh = threeScene.children.find(
      (obj) => obj instanceof THREE.InstancedMesh,
    ) as THREE.InstancedMesh;
    expect(restoredMesh).not.toBe(initialMesh);

    scene.dispose();
  });

  it('stops handleFrame immediately if onTierChange disposes the scene', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    let sceneRef: FlowerScene | null = null;
    const onTierChange = vi.fn(() => {
      sceneRef?.dispose();
    });

    sceneRef = new FlowerScene(canvas, makeConfig({ reducedMotion: false }), {
      initialTier: makeTier({ tier: 'high', maxInstances: 320, dprCap: 2 }),
      rendererFactory: () => mock.renderer,
      callbacks: { onTierChange },
    });

    flushRaf(16);
    for (let i = 0; i < SLOW_FRAME_WINDOW - 1; i += 1) {
      flushRaf(SLOW_FRAME_MS + 10);
    }

    mock.render.mockClear();
    flushRaf(SLOW_FRAME_MS + 10);

    expect(onTierChange).toHaveBeenCalledTimes(1);
    expect(mock.render).not.toHaveBeenCalled();
    expect(rafQueue.size).toBe(0);
  });

  it('guards non-finite tokenIndexHint values when resolving atlas UV rects', () => {
    const realDef = registry.getFlowerDefinition('sunflower');
    vi.spyOn(registry, 'getFlowerDefinition').mockReturnValue({
      ...realDef,
      generatePoints: () => [
        {
          startPos: [0, 0, 0],
          targetPos: [0, 0, 0],
          orient: [0, 0, 0, 1],
          part: 'petal',
          color: [255, 200, 80],
          bloomDelay: 0.2,
          swayWeight: 0.5,
          scale: 1,
          tokenIndexHint: Number.NaN,
        },
      ],
    });

    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: true }), {
      initialTier: makeTier({ maxInstances: 10 }),
      rendererFactory: () => mock.renderer,
    });

    const threeScene = mock.getLastScene()!;
    const mesh = threeScene.children.find(
      (obj) => obj instanceof THREE.InstancedMesh,
    ) as THREE.InstancedMesh;
    const uvAttr = mesh.geometry.getAttribute('aUvRect') as THREE.InstancedBufferAttribute;
    for (let i = 0; i < uvAttr.array.length; i += 1) {
      expect(Number.isFinite(uvAttr.array[i])).toBe(true);
    }
    expect(uvAttr.getZ(0)).toBeGreaterThan(0);
    expect(uvAttr.getW(0)).toBeGreaterThan(0);

    scene.dispose();
  });

  it('keeps playback and auto-tour disabled and notifies callbacks under reducedMotion', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const onPlayingChange = vi.fn();
    const onAutoTourChange = vi.fn();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: true }), {
      initialTier: makeTier({ maxInstances: 120 }),
      rendererFactory: () => mock.renderer,
      callbacks: { onPlayingChange, onAutoTourChange },
    });

    const threeScene = mock.getLastScene()!;
    const mesh = threeScene.children.find(
      (obj) => obj instanceof THREE.InstancedMesh,
    ) as THREE.InstancedMesh;
    const mat = mesh.material as THREE.ShaderMaterial;

    scene.setPlaying(true);
    expect(scene.isPlaying()).toBe(false);
    expect(onPlayingChange).toHaveBeenCalledWith(false);
    expect(rafQueue.size).toBe(0);

    scene.setAutoTour(true);
    expect(onAutoTourChange).toHaveBeenCalledWith(false);
    expect(rafQueue.size).toBe(0);

    onPlayingChange.mockClear();
    scene.replay();
    expect(scene.isPlaying()).toBe(false);
    expect(mat.uniforms.uPhaseProgress.value).toBe(1);
    expect(onPlayingChange).toHaveBeenCalledWith(false);
    expect(rafQueue.size).toBe(0);

    scene.dispose();
  });

  it('notifies onPlayingChange and onAutoTourChange when updateConfig enables reducedMotion', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const onPlayingChange = vi.fn();
    const onAutoTourChange = vi.fn();

    const scene = new FlowerScene(canvas, makeConfig({ reducedMotion: false }), {
      initialTier: makeTier({ maxInstances: 120 }),
      rendererFactory: () => mock.renderer,
      callbacks: { onPlayingChange, onAutoTourChange },
    });

    expect(scene.isPlaying()).toBe(true);
    scene.updateConfig(makeConfig({ reducedMotion: true }));

    expect(scene.isPlaying()).toBe(false);
    expect(onPlayingChange).toHaveBeenCalledWith(false);
    expect(onAutoTourChange).toHaveBeenCalledWith(false);
    expect(rafQueue.size).toBe(0);

    scene.dispose();
  });

  it('replays from progress 0 with Auto-Tour re-engaged on replay() and flower switch', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();
    const onAutoTourChange = vi.fn();
    const onPhaseChange = vi.fn();

    const scene = new FlowerScene(canvas, makeConfig({ flowerId: 'sunflower', reducedMotion: false }), {
      initialTier: makeTier({ maxInstances: 120 }),
      rendererFactory: () => mock.renderer,
      callbacks: { onAutoTourChange, onPhaseChange },
    });

    scene.seekPhase('quote');
    scene.orbitBy(0.4, 0.2);
    expect(onAutoTourChange).toHaveBeenLastCalledWith(false);

    onAutoTourChange.mockClear();
    onPhaseChange.mockClear();
    scene.replay();
    expect(onAutoTourChange).toHaveBeenCalledWith(true);
    expect(onPhaseChange).toHaveBeenLastCalledWith('stem', 0, 0);
    expect(scene.isCameraLocked()).toBe(true);

    scene.seekPhase('quote');
    expect(scene.isCameraLocked()).toBe(false);
    onPhaseChange.mockClear();
    scene.updateConfig(makeConfig({ flowerId: 'sunflower', paletteId: 'sunset-amber', reducedMotion: false }));
    expect(onPhaseChange).not.toHaveBeenCalledWith('stem', 0, 0);

    onAutoTourChange.mockClear();
    onPhaseChange.mockClear();
    scene.orbitBy(0.3, 0.1);
    scene.updateConfig(makeConfig({ flowerId: 'rose', reducedMotion: false }));
    expect(onAutoTourChange).toHaveBeenCalledWith(true);
    expect(onPhaseChange).toHaveBeenLastCalledWith('stem', 0, 0);
    expect(scene.isCameraLocked()).toBe(true);

    scene.dispose();
  });

  it('configures per-species uBloomMode uniform across Sunflower, Lily, Rose, Tulip, and Bouquet', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();

    const scene = new FlowerScene(canvas, makeConfig({ flowerId: 'sunflower' }), {
      initialTier: makeTier({ maxInstances: 120 }),
      rendererFactory: () => mock.renderer,
    });

    const getBloomMode = (): unknown => {
      const threeScene = mock.getLastScene()!;
      const mesh = threeScene.children.find(
        (obj) => obj instanceof THREE.InstancedMesh,
      ) as THREE.InstancedMesh;
      const mat = mesh.material as THREE.ShaderMaterial;
      return mat.uniforms.uBloomMode?.value;
    };

    expect(getBloomMode()).toBe(2); // Sunflower: radial outward petal generation

    scene.updateConfig(makeConfig({ flowerId: 'lily' }));
    expect(getBloomMode()).toBe(1); // Lily: enclosed pointed bud hiding stamens until bloom

    scene.updateConfig(makeConfig({ flowerId: 'rose' }));
    expect(getBloomMode()).toBe(0); // Rose: folded bud peel

    scene.updateConfig(makeConfig({ flowerId: 'tulip' }));
    expect(getBloomMode()).toBe(0); // Tulip: folded bud peel

    scene.updateConfig(makeConfig({ flowerId: 'bouquet' }));
    expect(getBloomMode()).toBe(3); // Bouquet: per-bloom emergence

    const bouquetScene = mock.getLastScene()!;
    const bouquetMesh = bouquetScene.children.find(
      (obj) => obj instanceof THREE.InstancedMesh,
    ) as THREE.InstancedMesh;
    const pivotAttr = bouquetMesh.geometry.getAttribute(
      'aBloomPivot',
    ) as THREE.InstancedBufferAttribute;
    const axisAttr = bouquetMesh.geometry.getAttribute(
      'aBloomAxis',
    ) as THREE.InstancedBufferAttribute;
    expect(pivotAttr).toBeDefined();
    expect(axisAttr).toBeDefined();

    const styles = new Set<number>();
    for (let i = 0; i < bouquetMesh.count; i += 1) {
      styles.add(axisAttr.getW(i));
    }
    expect(styles.has(0)).toBe(true); // Mini-roses: fold-bud bloom
    expect(styles.has(1)).toBe(true); // Mini-lily: enclosed bud bloom
    expect(styles.has(2)).toBe(true); // Mini-sunflowers: radial emergence

    scene.dispose();
  });

  it('packs butterfly hinge frame attributes and includes GPU wing-flap & hover animation for Bouquet', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();

    const scene = new FlowerScene(canvas, makeConfig({ flowerId: 'bouquet' }), {
      initialTier: makeTier({ maxInstances: 240 }),
      rendererFactory: () => mock.renderer,
    });

    const threeScene = mock.getLastScene()!;
    const mesh = threeScene.children.find(
      (obj) => obj instanceof THREE.InstancedMesh,
    ) as THREE.InstancedMesh;
    const metaAttr = mesh.geometry.getAttribute('aMeta') as THREE.InstancedBufferAttribute;
    const pivotAttr = mesh.geometry.getAttribute(
      'aBloomPivot',
    ) as THREE.InstancedBufferAttribute;
    const axisAttr = mesh.geometry.getAttribute(
      'aBloomAxis',
    ) as THREE.InstancedBufferAttribute;

    let butterflyCount = 0;
    for (let i = 0; i < mesh.count; i += 1) {
      if (metaAttr.getX(i) === 5) {
        butterflyCount += 1;
        expect(pivotAttr.getX(i)).toBeCloseTo(-1.02, 2);
        expect(pivotAttr.getY(i)).toBeCloseTo(1.24, 2);
        expect(pivotAttr.getZ(i)).toBeCloseTo(0.56, 2);
        const axLen = Math.hypot(
          axisAttr.getX(i),
          axisAttr.getY(i),
          axisAttr.getZ(i),
        );
        expect(axLen).toBeCloseTo(1, 3);
        expect(axisAttr.getX(i)).toBeGreaterThan(0.1);
      }
    }
    expect(butterflyCount).toBeGreaterThan(0);

    const material = mesh.material as THREE.ShaderMaterial;
    expect(material.vertexShader).toContain('quatMul');
    expect(material.vertexShader).toContain('bfFlap');

    scene.dispose();
  });

  it('switches uBloomMode to multi-bloom mode (3) when bloomCount is 3 or 5 on rose, lily, or tulip', () => {
    const canvas = document.createElement('canvas');
    const mock = createMockRenderer();

    const scene = new FlowerScene(
      canvas,
      makeConfig({ flowerId: 'rose', bloomCount: 3 }),
      {
        initialTier: makeTier({ maxInstances: 240 }),
        rendererFactory: () => mock.renderer,
      },
    );

    const getBloomMode = (): unknown => {
      const threeScene = mock.getLastScene()!;
      const mesh = threeScene.children.find(
        (obj) => obj instanceof THREE.InstancedMesh,
      ) as THREE.InstancedMesh;
      const mat = mesh.material as THREE.ShaderMaterial;
      return mat.uniforms.uBloomMode?.value;
    };

    expect(getBloomMode()).toBe(3);

    scene.updateConfig(makeConfig({ flowerId: 'lily', bloomCount: 5 }));
    expect(getBloomMode()).toBe(3);

    scene.updateConfig(makeConfig({ flowerId: 'lily', bloomCount: 1 }));
    expect(getBloomMode()).toBe(1);

    scene.updateConfig(makeConfig({ flowerId: 'tulip', bloomCount: 3 }));
    expect(getBloomMode()).toBe(3);

    // Sunflower ignores multi-bloom and stays on single radial mode (2)
    scene.updateConfig(makeConfig({ flowerId: 'sunflower', bloomCount: 5 }));
    expect(getBloomMode()).toBe(2);

    scene.dispose();
  });
});
