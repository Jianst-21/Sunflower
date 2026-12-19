import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FlowerScene, FlowerSceneOptions, SceneConfig } from '../engine/flower-scene';
import { CanvasToolbar } from './CanvasToolbar';
import { CodeTicker } from './CodeTicker';
import { FlowerCanvas, type FlowerCanvasHandle } from './FlowerCanvas';
import { PhaseBar } from './PhaseBar';

const originalPointerEvent = globalThis.PointerEvent;

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;

  constructor(type: string, params: PointerEventInit = {}) {
    super(type, params);
    this.pointerId = params.pointerId ?? 0;
    this.pointerType = params.pointerType ?? '';
  }
}

beforeAll(() => {
  if (typeof globalThis.PointerEvent === 'undefined') {
    Object.defineProperty(globalThis, 'PointerEvent', {
      configurable: true,
      writable: true,
      value: TestPointerEvent,
    });
  }
});

afterAll(() => {
  if (originalPointerEvent === undefined) {
    Reflect.deleteProperty(globalThis, 'PointerEvent');
  } else {
    Object.defineProperty(globalThis, 'PointerEvent', {
      configurable: true,
      writable: true,
      value: originalPointerEvent,
    });
  }
});

afterEach(() => {
  cleanup();
});

const SAMPLE_CONFIG: SceneConfig = {
  flowerId: 'sunflower',
  paletteId: 'classic-gold',
  wordPack: 'botanical',
  petalFont: 'serif',
  reducedMotion: false,
};

function createMockScene() {
  return {
    resize: vi.fn(),
    updateConfig: vi.fn(),
    setPlaying: vi.fn(),
    replay: vi.fn(),
    seekPhase: vi.fn(),
    setAutoTour: vi.fn(),
    orbitBy: vi.fn(),
    zoomBy: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    resetView: vi.fn(),
    captureCanvasDataUrl: vi.fn(() => 'data:image/png;base64,stub'),
    dispose: vi.fn(),
  };
}

describe('CanvasToolbar', () => {
  it('renders native text buttons with clear labels, accessible names, aria-pressed states, and no icons', () => {
    const handlers = {
      onTogglePlay: vi.fn(),
      onReplay: vi.fn(),
      onToggleAutoTour: vi.fn(),
      onZoomIn: vi.fn(),
      onZoomOut: vi.fn(),
      onResetView: vi.fn(),
      onTogglePreview: vi.fn(),
    };

    const { rerender } = render(
      <CanvasToolbar
        isPlaying={true}
        autoTour={false}
        isViewerPreview={false}
        showPreviewToggle={true}
        {...handlers}
      />,
    );

    const toolbar = screen.getByRole('toolbar', { name: 'Canvas controls' });
    const buttons = Array.from(toolbar.querySelectorAll('button'));
    expect(buttons).toHaveLength(7);
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Pause',
      'Replay',
      'Reset View',
      'Auto-Tour',
      'Zoom In',
      'Zoom Out',
      'Preview',
    ]);
    for (const button of buttons) {
      expect(button.getAttribute('type')).toBe('button');
      expect(button.querySelector('svg')).toBeNull();
    }

    const pauseBtn = screen.getByRole('button', { name: 'Pause animation' });
    expect(pauseBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Auto-tour camera' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: 'Preview recipient' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    pauseBtn.focus();
    expect(pauseBtn).toHaveFocus();

    fireEvent.click(pauseBtn);
    fireEvent.click(screen.getByRole('button', { name: 'Replay bloom' }));
    fireEvent.click(screen.getByRole('button', { name: 'Auto-tour camera' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset view' }));
    fireEvent.click(screen.getByRole('button', { name: 'Preview recipient' }));

    expect(handlers.onTogglePlay).toHaveBeenCalledTimes(1);
    expect(handlers.onReplay).toHaveBeenCalledTimes(1);
    expect(handlers.onToggleAutoTour).toHaveBeenCalledTimes(1);
    expect(handlers.onZoomIn).toHaveBeenCalledTimes(1);
    expect(handlers.onZoomOut).toHaveBeenCalledTimes(1);
    expect(handlers.onResetView).toHaveBeenCalledTimes(1);
    expect(handlers.onTogglePreview).toHaveBeenCalledTimes(1);

    rerender(
      <CanvasToolbar
        isPlaying={false}
        autoTour={true}
        isViewerPreview={true}
        showPreviewToggle={true}
        {...handlers}
      />,
    );

    const playBtn = screen.getByRole('button', { name: 'Play animation' });
    expect(playBtn).toHaveTextContent('Play');
    expect(playBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Auto-tour camera' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const exitPreviewBtn = screen.getByRole('button', { name: 'Exit preview' });
    expect(exitPreviewBtn).toHaveTextContent('Exit Preview');
    expect(exitPreviewBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('hides the preview toggle when showPreviewToggle is false', () => {
    render(
      <CanvasToolbar
        isPlaying={true}
        autoTour={true}
        isViewerPreview={false}
        showPreviewToggle={false}
        onTogglePlay={vi.fn()}
        onReplay={vi.fn()}
        onToggleAutoTour={vi.fn()}
        onZoomIn={vi.fn()}
        onZoomOut={vi.fn()}
        onResetView={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Preview recipient' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Exit preview' })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(6);
  });

  it('disables Zoom in, Zoom out, Reset view, and Auto-tour while cameraLocked is true', () => {
    render(
      <CanvasToolbar
        isPlaying={true}
        autoTour={true}
        cameraLocked={true}
        isViewerPreview={false}
        showPreviewToggle={true}
        onTogglePlay={vi.fn()}
        onReplay={vi.fn()}
        onToggleAutoTour={vi.fn()}
        onZoomIn={vi.fn()}
        onZoomOut={vi.fn()}
        onResetView={vi.fn()}
        onTogglePreview={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reset view' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Auto-tour camera' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Pause animation' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Replay bloom' })).toBeEnabled();
  });
});

describe('PhaseBar', () => {
  it('renders all 4 phase buttons, marks active step, invokes onSeekPhase, and formats elapsed time', () => {
    const onSeekPhase = vi.fn();

    render(
      <PhaseBar
        activePhase="bloom"
        progress={0.5}
        elapsedSeconds={8}
        onSeekPhase={onSeekPhase}
      />,
    );

    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Stem', 'Bud', 'Bloom', 'Quote']);

    const stem = screen.getByRole('button', { name: 'Stem' });
    const bud = screen.getByRole('button', { name: 'Bud' });
    const bloom = screen.getByRole('button', { name: 'Bloom' });
    const quote = screen.getByRole('button', { name: 'Quote' });

    expect(bud).toHaveAttribute('type', 'button');
    expect(bud).not.toHaveAttribute('aria-current');
    expect(stem).not.toHaveAttribute('aria-current');
    expect(bloom).toHaveAttribute('aria-current', 'step');
    expect(quote).not.toHaveAttribute('aria-current');

    fireEvent.click(bud);
    fireEvent.click(stem);
    fireEvent.click(bloom);
    fireEvent.click(quote);

    expect(onSeekPhase.mock.calls).toEqual([
      ['bud'],
      ['stem'],
      ['bloom'],
      ['quote'],
    ]);

    expect(screen.getByText('00:08')).toBeInTheDocument();
    const timer = screen.getByText('00:08').closest('time');
    expect(timer).not.toBeNull();
    expect(timer).not.toHaveAttribute('aria-label');
    expect(timer).toHaveAttribute('datetime', 'PT8S');
    expect(timer).toHaveTextContent('Elapsed time 00:08');
  });

  it('clamps elapsed display safely and drives progress via transform scaleX', () => {
    const { container } = render(
      <PhaseBar
        activePhase="quote"
        progress={1.2}
        elapsedSeconds={16.9}
        onSeekPhase={vi.fn()}
      />,
    );

    const timerText = screen.getByText('00:16');
    expect(timerText).toBeInTheDocument();
    expect(timerText.closest('time')).toHaveAttribute('datetime', 'PT16S');
    expect(timerText.closest('time')).not.toHaveAttribute('aria-label');
    const fill = container.querySelector('[data-testid="phase-progress-fill"]');
    expect(fill).not.toBeNull();
    expect(fill).toHaveStyle({ transform: 'scaleX(1)' });
  });
});

describe('CodeTicker', () => {
  const lines = [
    'const goldenAngle = Math.PI * (3 - Math.sqrt(5));',
    'const radius = Math.sqrt(i) * spread;',
    'const theta = i * goldenAngle;',
    'const y = petalCurve(radius);',
    'const glow = smoothstep(0.2, 0.9, radius);',
  ];

  it('renders nothing in the DOM when visible is false', () => {
    const { container } = render(
      <CodeTicker
        visible={false}
        flowerName="Sunflower"
        codeLines={lines}
        progress={0.5}
      />,
    );

    expect(container.firstChild).toBeNull();
  });

  it('reveals lines progressively from at least 2 at progress 0 to all lines by progress 0.85', () => {
    const { rerender } = render(
      <CodeTicker
        visible={true}
        flowerName="Sunflower"
        codeLines={lines}
        progress={0}
      />,
    );

    const region = screen.getByRole('region', { name: 'Sunflower procedural code' });
    expect(region).toBeInTheDocument();
    const scrollRegion = screen.getByRole('region', {
      name: 'Sunflower procedural code lines',
    });
    expect(scrollRegion).toHaveAttribute('tabindex', '0');
    expect(region.querySelectorAll('li')).toHaveLength(2);
    expect(screen.getByText(lines[0])).toBeInTheDocument();
    expect(screen.getByText(lines[1])).toBeInTheDocument();
    expect(screen.queryByText(lines[4])).toBeNull();

    rerender(
      <CodeTicker
        visible={true}
        flowerName="Sunflower"
        codeLines={lines}
        progress={0.85}
      />,
    );

    expect(region.querySelectorAll('li')).toHaveLength(lines.length);
    for (const line of lines) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
  });
});

describe('FlowerCanvas', () => {
  it('mounts via injected sceneFactory, exposes handle methods, handles gestures, updates config, and disposes on unmount', () => {
    const mockScene = createMockScene();
    let capturedOptions: FlowerSceneOptions | undefined;

    const sceneFactory = vi.fn(
      (_canvas: HTMLCanvasElement, _config: SceneConfig, options?: FlowerSceneOptions) => {
        capturedOptions = options;
        return mockScene as unknown as FlowerScene;
      },
    );

    const onPhaseChange = vi.fn();
    const onPlayingChange = vi.fn();
    const onAutoTourChange = vi.fn();
    const onTierChange = vi.fn();
    const ref = createRef<FlowerCanvasHandle>();

    const { rerender, unmount } = render(
      <FlowerCanvas
        ref={ref}
        config={SAMPLE_CONFIG}
        sceneFactory={sceneFactory}
        onPhaseChange={onPhaseChange}
        onPlayingChange={onPlayingChange}
        onAutoTourChange={onAutoTourChange}
        onTierChange={onTierChange}
        ariaLabel="Sunflower 3D canvas"
      />,
    );

    expect(sceneFactory).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Preparing 3D bloom...')).toBeNull();

    const canvas = screen.getByRole('img', { name: 'Sunflower 3D canvas' });
    expect(canvas).toBeInTheDocument();

    capturedOptions?.callbacks?.onPhaseChange?.('stem', 0.3, 4.8);
    capturedOptions?.callbacks?.onPlayingChange?.(false);
    capturedOptions?.callbacks?.onAutoTourChange?.(false);
    const mockTier = {
      tier: 'medium' as const,
      maxInstances: 6000,
      dustCount: 80,
      dprCap: 1.5,
      quadScale: 1.35,
      atlasSize: 1024,
    };
    capturedOptions?.callbacks?.onTierChange?.(mockTier);
    expect(onPhaseChange).toHaveBeenCalledWith('stem', 0.3, 4.8);
    expect(onPlayingChange).toHaveBeenCalledWith(false);
    expect(onAutoTourChange).toHaveBeenCalledWith(false);
    expect(onTierChange).toHaveBeenCalledWith(mockTier);

    ref.current?.setPlaying(false);
    ref.current?.replay();
    ref.current?.seekPhase('bloom');
    ref.current?.setAutoTour(true);
    ref.current?.zoomIn();
    ref.current?.zoomOut();
    ref.current?.resetView();
    const dataUrl = ref.current?.captureCanvasDataUrl();

    expect(mockScene.setPlaying).toHaveBeenCalledWith(false);
    expect(mockScene.replay).toHaveBeenCalledTimes(1);
    expect(mockScene.seekPhase).toHaveBeenCalledWith('bloom');
    expect(mockScene.setAutoTour).toHaveBeenCalledWith(true);
    expect(mockScene.zoomIn).toHaveBeenCalledTimes(1);
    expect(mockScene.zoomOut).toHaveBeenCalledTimes(1);
    expect(mockScene.resetView).toHaveBeenCalledTimes(1);
    expect(dataUrl).toBe('data:image/png;base64,stub');

    fireEvent.pointerDown(canvas, { pointerId: 1, button: 0, pointerType: 'mouse', clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 120, clientY: 110 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(mockScene.orbitBy).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(canvas, { pointerId: 2, pointerType: 'touch', clientX: 0, clientY: 0 });
    fireEvent.pointerDown(canvas, { pointerId: 3, pointerType: 'touch', clientX: 100, clientY: 0 });
    fireEvent.pointerMove(canvas, { pointerId: 3, clientX: 140, clientY: 0 });
    fireEvent.pointerUp(canvas, { pointerId: 2 });
    fireEvent.pointerUp(canvas, { pointerId: 3 });
    expect(mockScene.zoomBy).toHaveBeenCalledTimes(1);
    const pinchDelta = mockScene.zoomBy.mock.calls[0][0] as number;
    expect(pinchDelta).toBeLessThan(0);

    fireEvent.wheel(canvas, { deltaY: 120 });
    expect(mockScene.zoomBy).toHaveBeenCalledTimes(2);
    expect(mockScene.zoomBy.mock.calls[1][0]).toBeGreaterThan(0);

    fireEvent.pointerDown(canvas, { pointerId: 4, button: 2, pointerType: 'mouse', clientX: 10, clientY: 10 });
    fireEvent.pointerMove(canvas, { pointerId: 4, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(canvas, { pointerId: 4 });
    expect(mockScene.orbitBy).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(canvas, { pointerId: 5, button: 0, pointerType: 'mouse', clientX: 50, clientY: 50 });
    fireEvent(
      canvas,
      new TestPointerEvent('lostpointercapture', { pointerId: 5, pointerType: 'mouse', bubbles: true }),
    );
    fireEvent.pointerMove(canvas, { pointerId: 5, clientX: 90, clientY: 90 });
    expect(mockScene.orbitBy).toHaveBeenCalledTimes(1);

    rerender(
      <FlowerCanvas
        ref={ref}
        config={{ ...SAMPLE_CONFIG, flowerId: 'rose' }}
        sceneFactory={sceneFactory}
        onPhaseChange={onPhaseChange}
        onAutoTourChange={onAutoTourChange}
        onTierChange={onTierChange}
        ariaLabel="Sunflower 3D canvas"
      />,
    );

    expect(sceneFactory).toHaveBeenCalledTimes(1);
    expect(mockScene.updateConfig).toHaveBeenCalledWith(
      expect.objectContaining({ flowerId: 'rose' }),
    );

    unmount();
    expect(mockScene.dispose).toHaveBeenCalledTimes(1);
  });

  it('renders accessible WebGL error fallback with Retry 3D View when sceneFactory throws', () => {
    const mockScene = createMockScene();
    const onContextError = vi.fn();
    let attempt = 0;

    const sceneFactory = vi.fn(() => {
      attempt += 1;
      if (attempt === 1) {
        throw new Error('WebGL context unavailable');
      }
      return mockScene as unknown as FlowerScene;
    });

    render(
      <FlowerCanvas
        config={SAMPLE_CONFIG}
        sceneFactory={sceneFactory}
        onContextError={onContextError}
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(alert).toHaveTextContent(/WebGL/i);
    expect(onContextError).toHaveBeenCalledWith('WebGL context unavailable');

    const retryButton = screen.getByRole('button', { name: 'Retry 3D View' });
    expect(retryButton).toHaveAttribute('type', 'button');
    fireEvent.click(retryButton);

    expect(sceneFactory).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the accessible error alert if the scene reports context loss', () => {
    const mockScene = createMockScene();
    const onContextError = vi.fn();
    let capturedOptions: FlowerSceneOptions | undefined;

    const sceneFactory = vi.fn(
      (_canvas: HTMLCanvasElement, _config: SceneConfig, options?: FlowerSceneOptions) => {
        capturedOptions = options;
        return mockScene as unknown as FlowerScene;
      },
    );

    render(
      <FlowerCanvas
        config={SAMPLE_CONFIG}
        sceneFactory={sceneFactory}
        onContextError={onContextError}
      />,
    );

    act(() => {
      capturedOptions?.callbacks?.onContextError?.('WebGL rendering context was lost.');
    });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('WebGL rendering context was lost.');
    expect(screen.getByRole('button', { name: 'Retry 3D View' })).toBeInTheDocument();
    expect(onContextError).toHaveBeenCalledWith('WebGL rendering context was lost.');
    expect(mockScene.dispose).toHaveBeenCalledTimes(1);
  });

  it('resizes the scene via window resize fallback when ResizeObserver is unavailable', () => {
    const mockScene = createMockScene();
    const sceneFactory = vi.fn(
      () => mockScene as unknown as FlowerScene,
    );
    const originalRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = () =>
      ({
        width: 640,
        height: 480,
        top: 0,
        left: 0,
        right: 640,
        bottom: 480,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    try {
      render(
        <FlowerCanvas
          config={SAMPLE_CONFIG}
          sceneFactory={sceneFactory}
        />,
      );

      mockScene.resize.mockClear();
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });
      expect(mockScene.resize).toHaveBeenCalledWith(640, 480);
    } finally {
      Element.prototype.getBoundingClientRect = originalRect;
    }
  });
});
