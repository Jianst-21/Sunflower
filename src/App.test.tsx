import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnimationPhase } from './engine/camera-rig';
import type {
  FlowerScene,
  FlowerSceneOptions,
  SceneConfig,
} from './engine/flower-scene';
import { exportFlowerSnapshot } from './engine/snapshot';
import { buildShareUrl, DEFAULT_SHARE_STATE } from './state/share-url';
import { App } from './App';

vi.mock('./engine/snapshot', () => ({
  exportFlowerSnapshot: vi.fn(),
}));

const mockedExportSnapshot = vi.mocked(exportFlowerSnapshot);

interface MockSceneBundle {
  scene: ReturnType<typeof createMockSceneMethods>;
  emitPhase: (
    phase: AnimationPhase,
    progress: number,
    elapsedSeconds: number,
  ) => void;
  getLastConfig: () => SceneConfig | null;
}

function createMockSceneMethods() {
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
    captureCanvasDataUrl: vi.fn(() => 'data:image/png;base64,canvasstub'),
    dispose: vi.fn(),
  };
}

function createSceneHarness(): {
  factory: (
    canvas: HTMLCanvasElement,
    config: SceneConfig,
    options?: FlowerSceneOptions,
  ) => FlowerScene;
  bundle: MockSceneBundle;
} {
  let onPhaseChange:
    | ((phase: AnimationPhase, progress: number, elapsedSeconds: number) => void)
    | undefined;
  let lastConfig: SceneConfig | null = null;
  const scene = createMockSceneMethods();
  scene.updateConfig.mockImplementation((nextConfig: SceneConfig) => {
    lastConfig = nextConfig;
  });

  const factory = (
    _canvas: HTMLCanvasElement,
    config: SceneConfig,
    options?: FlowerSceneOptions,
  ): FlowerScene => {
    lastConfig = config;
    onPhaseChange = options?.callbacks?.onPhaseChange;
    onPhaseChange?.('bud', 0, 0);
    return scene as unknown as FlowerScene;
  };

  return {
    factory,
    bundle: {
      scene,
      emitPhase: (phase, progress, elapsedSeconds) => {
        onPhaseChange?.(phase, progress, elapsedSeconds);
      },
      getLastConfig: () => lastConfig,
    },
  };
}

function setClipboardMock(impl: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: vi.fn(impl),
    },
  });
}

describe('App integration', () => {
  beforeEach(() => {
    mockedExportSnapshot.mockReset();
    mockedExportSnapshot.mockResolvedValue({
      dataUrl: 'data:image/png;base64,exported',
      downloadTriggered: true,
      filename: 'sunflower-bloom.png',
    });
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('renders Studio Mode defaults and switches mobile tab panels accessibly', () => {
    const { factory } = createSceneHarness();
    render(<App initialSearch="" sceneFactory={factory} />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Sunflower' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sunflower/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText(/procedural code/i)).not.toBeInTheDocument();

    const tablist = screen.getByRole('tablist', { name: /studio sections/i });
    const flowerTab = within(tablist).getByRole('tab', { name: 'Flower' });
    const textTab = within(tablist).getByRole('tab', { name: 'Text' });
    const shareTab = within(tablist).getByRole('tab', { name: 'Share' });

    expect(flowerTab).toHaveAttribute('aria-selected', 'true');
    expect(textTab).toHaveAttribute('aria-selected', 'false');
    expect(shareTab).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(textTab);
    expect(textTab).toHaveAttribute('aria-selected', 'true');
    expect(flowerTab).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('button', { name: 'Poetic Serif' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('switch', { name: 'Show Live Code' })).toHaveAttribute(
      'aria-checked',
      'false',
    );

    fireEvent.click(shareTab);
    expect(shareTab).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('button', { name: 'Copy Share Link' }),
    ).toBeInTheDocument();
  });

  it('updates available palettes when switching flower species', () => {
    const { factory, bundle } = createSceneHarness();
    render(<App initialSearch="" sceneFactory={factory} />);

    const roseButton = screen.getByRole('button', { name: /Rose/i });
    fireEvent.click(roseButton);

    expect(roseButton).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Blush Rose/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Deep Crimson/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Moonlight White/i }),
    ).toBeInTheDocument();
    expect(bundle.getLastConfig()?.flowerId).toBe('rose');
  });

  it('toggles live code ticker and previews recipient view', () => {
    const { factory, bundle } = createSceneHarness();
    render(<App initialSearch="" sceneFactory={factory} />);

    fireEvent.click(screen.getByRole('tab', { name: 'Text' }));
    const codeSwitch = screen.getByRole('switch', { name: 'Show Live Code' });
    fireEvent.click(codeSwitch);

    expect(codeSwitch).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByRole('region', { name: /sunflower procedural code lines/i }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'For Bright Mornings' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Preview recipient' }));

    expect(
      screen.queryByRole('tablist', { name: /studio sections/i }),
    ).not.toBeInTheDocument();

    act(() => {
      bundle.emitPhase('quote', 1, 16);
    });
    expect(screen.getByText('For Bright Mornings')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back to Studio' }));
    expect(
      screen.getByRole('tablist', { name: /studio sections/i }),
    ).toBeInTheDocument();
  });

  it('opens Viewer Mode from share URL and renders XSS payloads strictly as text nodes', () => {
    const xssPayload = '<img src=x onerror=alert(1)>';
    const shareUrl = buildShareUrl('https://sunflower.example/', {
      ...DEFAULT_SHARE_STATE,
      flower: 'rose',
      palette: 'deep-crimson',
      title: 'Warm Note',
      message: xssPayload,
      sender: 'From your friend',
    });
    const search = new URL(shareUrl).search;
    const { factory, bundle } = createSceneHarness();

    const { container } = render(
      <App initialSearch={search} sceneFactory={factory} />,
    );

    expect(
      screen.queryByRole('tablist', { name: /studio sections/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Greeting message' }),
    ).not.toBeInTheDocument();

    act(() => {
      bundle.emitPhase('quote', 1, 16);
    });

    expect(screen.getByText('Warm Note')).toBeInTheDocument();
    expect(screen.getByText(xssPayload)).toBeInTheDocument();
    expect(screen.getByText('From your friend')).toBeInTheDocument();
    expect(container.querySelectorAll('img')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Create Your Own' }));
    expect(
      screen.getByRole('tablist', { name: /studio sections/i }),
    ).toBeInTheDocument();
    expect(window.location.search).toBe('');
  });

  it('renders no quote card in Viewer Mode when greeting fields are empty', () => {
    const shareUrl = buildShareUrl('https://sunflower.example/', {
      ...DEFAULT_SHARE_STATE,
      flower: 'tulip',
      palette: 'coral-spring',
    });
    const search = new URL(shareUrl).search;
    const { factory, bundle } = createSceneHarness();

    render(<App initialSearch={search} sceneFactory={factory} />);

    act(() => {
      bundle.emitPhase('quote', 1, 16);
    });

    expect(
      screen.queryByRole('region', { name: 'Greeting message' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Create Your Own' }),
    ).toBeInTheDocument();
  });

  it('shows ErrorBanner for malformed share URL and resets on Load Default Sunflower', () => {
    window.history.replaceState({}, '', '/?d=%%%bad%%%');
    const { factory } = createSceneHarness();

    render(<App initialSearch="?d=%%%bad%%%" sceneFactory={factory} />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/could not be opened/i);
    const canvas = screen.getByRole('img', {
      name: /interactive 3d sunflower word animation/i,
    });
    expect(
      alert.compareDocumentPosition(canvas) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(
      within(alert).getByRole('button', { name: 'Load Default Sunflower' }),
    );

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(window.location.search).toBe('');
    expect(screen.getByRole('button', { name: /Sunflower/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('handles clipboard success and manual-copy fallback on Copy Share Link', async () => {
    setClipboardMock(() => Promise.resolve());
    const { factory } = createSceneHarness();

    render(<App initialSearch="" sceneFactory={factory} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Share' }));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy Share Link' }));
    });
    expect(screen.getByText(/Link copied/i)).toBeInTheDocument();

    setClipboardMock(() => Promise.reject(new Error('Permission denied')));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy Share Link' }));
    });

    const manualInput = screen.getByLabelText('Shareable link');
    expect(manualInput).toBeInTheDocument();
    expect(manualInput).toHaveAttribute('readonly');
    expect((manualInput as HTMLInputElement).value).toContain('?d=');
    expect(
      screen.getByText(/Clipboard access was blocked/i),
    ).toBeInTheDocument();
  });

  it('opens SnapshotModal when download is blocked and closes on Escape restoring focus', async () => {
    mockedExportSnapshot.mockResolvedValue({
      dataUrl: 'data:image/png;base64,blockedpng',
      downloadTriggered: false,
      filename: 'sunflower-bloom.png',
    });
    const { factory } = createSceneHarness();

    render(<App initialSearch="" sceneFactory={factory} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Share' }));

    const downloadBtn = screen.getByRole('button', { name: 'Download PNG' });
    downloadBtn.focus();

    await act(async () => {
      fireEvent.click(downloadBtn);
    });

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Press and hold/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('img', {
        name: 'Snapshot of your 3D digital flower',
      }),
    ).toHaveAttribute('src', 'data:image/png;base64,blockedpng');

    const closeBtn = within(dialog).getByRole('button', { name: 'Close' });
    expect(closeBtn).toHaveFocus();

    closeBtn.blur();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(closeBtn).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(downloadBtn).toHaveFocus();
  });

  it('disables Play/Pause and Auto-Tour controls under prefers-reduced-motion: reduce', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;

    try {
      const { factory, bundle } = createSceneHarness();
      render(<App initialSearch="" sceneFactory={factory} />);

      const playButton = screen.getByRole('button', { name: 'Play animation' });
      const autoTourButton = screen.getByRole('button', { name: 'Auto-tour camera' });

      expect(playButton).toBeDisabled();
      expect(playButton).toHaveAttribute('aria-pressed', 'false');
      expect(autoTourButton).toBeDisabled();
      expect(autoTourButton).toHaveAttribute('aria-pressed', 'false');

      expect(screen.getByRole('button', { name: 'Replay bloom' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Reset view' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Zoom out' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Preview recipient' })).toBeEnabled();

      fireEvent.click(screen.getByRole('button', { name: 'Replay bloom' }));
      expect(bundle.scene.replay).toHaveBeenCalledTimes(1);
      expect(playButton).toBeDisabled();
      expect(playButton).toHaveAttribute('aria-pressed', 'false');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('shows Single / 3 Blooms / 5 Blooms selector only for Rose, Lily, and Tulip and syncs scene config', () => {
    const { factory, bundle } = createSceneHarness();
    render(<App initialSearch="" sceneFactory={factory} />);

    // Hidden for default Sunflower
    expect(screen.queryByRole('button', { name: '3 Blooms' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '5 Blooms' })).not.toBeInTheDocument();

    // Visible for Rose
    fireEvent.click(screen.getByRole('button', { name: /Rose/i }));
    const singleBtn = screen.getByRole('button', { name: 'Single' });
    const trioBtn = screen.getByRole('button', { name: '3 Blooms' });
    const fiveBtn = screen.getByRole('button', { name: '5 Blooms' });
    expect(singleBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(trioBtn);
    expect(trioBtn).toHaveAttribute('aria-pressed', 'true');
    expect(bundle.getLastConfig()?.bloomCount).toBe(3);

    fireEvent.click(fiveBtn);
    expect(fiveBtn).toHaveAttribute('aria-pressed', 'true');
    expect(bundle.getLastConfig()?.bloomCount).toBe(5);

    // Switching to Lily preserves multi-bloom count
    fireEvent.click(screen.getByRole('button', { name: /Lily/i }));
    expect(screen.getByRole('button', { name: '5 Blooms' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(bundle.getLastConfig()?.bloomCount).toBe(5);

    // Switching to Bouquet hides selector and resets bloomCount to 1
    fireEvent.click(screen.getByRole('button', { name: /Bouquet/i }));
    expect(screen.queryByRole('button', { name: '3 Blooms' })).not.toBeInTheDocument();
    expect(bundle.getLastConfig()?.bloomCount).toBe(1);
  });
});
