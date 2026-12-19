import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { TierConfig } from '../core/device-tier';
import type { AnimationPhase } from '../engine/camera-rig';
import {
  FlowerScene,
  type FlowerSceneOptions,
  type SceneConfig,
} from '../engine/flower-scene';
import styles from './CanvasStage.module.css';

const ORBIT_SENSITIVITY = 0.006;
const PINCH_ZOOM_SENSITIVITY = 0.015;
const WHEEL_ZOOM_SENSITIVITY = 0.003;
const DEFAULT_ARIA_LABEL = 'Interactive 3D botanical word animation';
const FALLBACK_ERROR_MESSAGE =
  'WebGL could not start on this device. You can retry initializing the 3D view.';

export interface FlowerCanvasHandle {
  setPlaying: (playing: boolean) => void;
  replay: () => void;
  seekPhase: (phase: AnimationPhase) => void;
  setAutoTour: (enabled: boolean) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  captureCanvasDataUrl: () => string | null;
}

export interface FlowerCanvasProps {
  config: SceneConfig;
  cameraLocked?: boolean;
  sceneFactory?: (
    canvas: HTMLCanvasElement,
    config: SceneConfig,
    options?: FlowerSceneOptions,
  ) => FlowerScene;
  onPhaseChange?: (
    phase: AnimationPhase,
    progress: number,
    elapsedSeconds: number,
  ) => void;
  onPlayingChange?: (playing: boolean) => void;
  onAutoTourChange?: (enabled: boolean) => void;
  onTierChange?: (tier: TierConfig) => void;
  onContextError?: (message: string) => void;
  ariaLabel?: string;
}

interface PointerPoint {
  x: number;
  y: number;
}

function defaultSceneFactory(
  canvas: HTMLCanvasElement,
  config: SceneConfig,
  options?: FlowerSceneOptions,
): FlowerScene {
  return new FlowerScene(canvas, config, options);
}

function getPinchDistance(pointers: Map<number, PointerPoint>): number | null {
  if (pointers.size < 2) {
    return null;
  }
  const values = pointers.values();
  const first = values.next().value;
  const second = values.next().value;
  if (!first || !second) {
    return null;
  }
  return Math.hypot(second.x - first.x, second.y - first.y);
}

function serializeConfigKey(config: SceneConfig): string {
  return JSON.stringify([
    config.flowerId,
    config.paletteId ?? '',
    config.bloomCount ?? 1,
    config.wordPack,
    config.petalFont,
    config.reducedMotion,
    config.customWords ?? null,
  ]);
}

function normalizeWheelDeltaY(event: WheelEvent): number {
  if (event.deltaMode === 1) {
    return event.deltaY * 16;
  }
  if (event.deltaMode === 2) {
    return event.deltaY * 100;
  }
  return event.deltaY;
}

export const FlowerCanvas = forwardRef<FlowerCanvasHandle, FlowerCanvasProps>(
  function FlowerCanvas(
    {
      config,
      cameraLocked = false,
      sceneFactory,
      onPhaseChange,
      onPlayingChange,
      onAutoTourChange,
      onTierChange,
      onContextError,
      ariaLabel = DEFAULT_ARIA_LABEL,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const sceneRef = useRef<FlowerScene | null>(null);
    const activePointersRef = useRef<Map<number, PointerPoint>>(new Map());
    const lastPinchDistanceRef = useRef<number | null>(null);
    const mountedConfigKeyRef = useRef<string | null>(null);

    const configRef = useRef<SceneConfig>(config);
    configRef.current = config;

    const sceneFactoryRef = useRef(sceneFactory);
    sceneFactoryRef.current = sceneFactory;

    const callbacksRef = useRef({
      onPhaseChange,
      onPlayingChange,
      onAutoTourChange,
      onTierChange,
      onContextError,
    });
    callbacksRef.current = {
      onPhaseChange,
      onPlayingChange,
      onAutoTourChange,
      onTierChange,
      onContextError,
    };

    const [retryCount, setRetryCount] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isDragging, setIsDragging] = useState(false);

    const disposeActiveScene = useCallback(() => {
      if (sceneRef.current) {
        sceneRef.current.dispose();
        sceneRef.current = null;
      }
      mountedConfigKeyRef.current = null;
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        setPlaying: (playing) => {
          sceneRef.current?.setPlaying(playing);
        },
        replay: () => {
          sceneRef.current?.replay();
        },
        seekPhase: (phase) => {
          sceneRef.current?.seekPhase(phase);
        },
        setAutoTour: (enabled) => {
          sceneRef.current?.setAutoTour(enabled);
        },
        zoomIn: () => {
          sceneRef.current?.zoomIn();
        },
        zoomOut: () => {
          sceneRef.current?.zoomOut();
        },
        resetView: () => {
          sceneRef.current?.resetView();
        },
        captureCanvasDataUrl: () => {
          return sceneRef.current?.captureCanvasDataUrl() ?? null;
        },
      }),
      [],
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container || errorMessage !== null) {
        return;
      }

      const activePointers = activePointersRef.current;
      const factory = sceneFactoryRef.current ?? defaultSceneFactory;
      const initialConfig = configRef.current;

      let scene: FlowerScene;
      try {
        scene = factory(canvas, initialConfig, {
          callbacks: {
            onPhaseChange: (phase, progress, elapsedSeconds) => {
              callbacksRef.current.onPhaseChange?.(
                phase,
                progress,
                elapsedSeconds,
              );
            },
            onPlayingChange: (playing) => {
              callbacksRef.current.onPlayingChange?.(playing);
            },
            onAutoTourChange: (enabled) => {
              callbacksRef.current.onAutoTourChange?.(enabled);
            },
            onTierChange: (tier) => {
              callbacksRef.current.onTierChange?.(tier);
            },
            onContextError: (message) => {
              disposeActiveScene();
              setErrorMessage(message || FALLBACK_ERROR_MESSAGE);
              setIsLoading(false);
              callbacksRef.current.onContextError?.(
                message || FALLBACK_ERROR_MESSAGE,
              );
            },
          },
        });
      } catch (error) {
        const message =
          error instanceof Error && error.message
            ? error.message
            : FALLBACK_ERROR_MESSAGE;
        setErrorMessage(message);
        setIsLoading(false);
        callbacksRef.current.onContextError?.(message);
        return;
      }

      sceneRef.current = scene;
      mountedConfigKeyRef.current = serializeConfigKey(initialConfig);
      setIsLoading(false);

      const syncSize = () => {
        const rect = container.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          scene.resize(rect.width, rect.height);
        }
      };

      syncSize();

      let observer: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver((entries) => {
          const entry = entries[0];
          if (!entry) {
            return;
          }
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            scene.resize(width, height);
          }
        });
        observer.observe(container);
      } else {
        window.addEventListener('resize', syncSize);
      }

      const handleWheel = (event: WheelEvent) => {
        event.preventDefault();
        const delta = normalizeWheelDeltaY(event) * WHEEL_ZOOM_SENSITIVITY;
        if (Number.isFinite(delta) && delta !== 0) {
          scene.zoomBy(delta);
        }
      };

      // Non-passive listener lets wheel zoom prevent outer page scroll.
      canvas.addEventListener('wheel', handleWheel, { passive: false });

      return () => {
        canvas.removeEventListener('wheel', handleWheel);
        if (observer) {
          observer.disconnect();
        } else {
          window.removeEventListener('resize', syncSize);
        }
        activePointers.clear();
        lastPinchDistanceRef.current = null;
        if (sceneRef.current === scene) {
          scene.dispose();
          sceneRef.current = null;
          mountedConfigKeyRef.current = null;
        }
      };
    }, [retryCount, errorMessage, disposeActiveScene]);

    const configKey = serializeConfigKey(config);
    useEffect(() => {
      const scene = sceneRef.current;
      if (!scene || mountedConfigKeyRef.current === configKey) {
        return;
      }
      mountedConfigKeyRef.current = configKey;
      scene.updateConfig(configRef.current);
    }, [configKey]);

    const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) {
        return;
      }
      const canvas = event.currentTarget;
      try {
        canvas.setPointerCapture?.(event.pointerId);
      } catch {
        // Synthetic test events or unsupported capture targets can safely skip capture.
      }
      activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      if (activePointersRef.current.size >= 2) {
        lastPinchDistanceRef.current = getPinchDistance(
          activePointersRef.current,
        );
        setIsDragging(false);
      } else {
        setIsDragging(true);
      }
    };

    const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const pointers = activePointersRef.current;
      const previous = pointers.get(event.pointerId);
      if (!previous) {
        return;
      }

      pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      const scene = sceneRef.current;
      if (!scene) {
        return;
      }

      if (pointers.size >= 2) {
        const nextDistance = getPinchDistance(pointers);
        if (
          lastPinchDistanceRef.current !== null &&
          nextDistance !== null &&
          Number.isFinite(nextDistance)
        ) {
          const zoomDelta =
            (lastPinchDistanceRef.current - nextDistance) *
            PINCH_ZOOM_SENSITIVITY;
          if (zoomDelta !== 0) {
            scene.zoomBy(zoomDelta);
          }
        }
        lastPinchDistanceRef.current = nextDistance;
        return;
      }

      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      if (dx !== 0 || dy !== 0) {
        scene.orbitBy(-dx * ORBIT_SENSITIVITY, dy * ORBIT_SENSITIVITY);
      }
    };

    const releasePointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const canvas = event.currentTarget;
      try {
        if (canvas.hasPointerCapture?.(event.pointerId)) {
          canvas.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore capture release errors on synthetic or already-released pointers.
      }
      activePointersRef.current.delete(event.pointerId);
      if (activePointersRef.current.size < 2) {
        lastPinchDistanceRef.current = null;
      }
      if (activePointersRef.current.size === 0) {
        setIsDragging(false);
      }
    };

    const handleRetry = () => {
      disposeActiveScene();
      setErrorMessage(null);
      setIsLoading(true);
      setRetryCount((count) => count + 1);
    };

    return (
      <div ref={containerRef} className={styles.stageContainer}>
        {errorMessage !== null ? (
          <div className={styles.errorState} role="alert">
            <div className={styles.errorCard}>
              <p className={styles.errorTitle}>3D view unavailable</p>
              <p className={styles.errorMessage}>{errorMessage}</p>
              <button
                type="button"
                className={styles.retryButton}
                onClick={handleRetry}
              >
                Retry 3D View
              </button>
            </div>
          </div>
        ) : (
          <>
            <canvas
              key={retryCount}
              ref={canvasRef}
              className={styles.canvas}
              role="img"
              aria-label={ariaLabel}
              data-locked={cameraLocked ? 'true' : 'false'}
              data-dragging={!cameraLocked && isDragging ? 'true' : 'false'}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={releasePointer}
              onPointerCancel={releasePointer}
              onLostPointerCapture={releasePointer}
            />
            {isLoading ? (
              <div
                className={styles.loadingState}
                role="status"
                aria-live="polite"
              >
                Preparing 3D bloom...
              </div>
            ) : null}
          </>
        )}
      </div>
    );
  },
);
