import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CanvasToolbar } from './components/CanvasToolbar';
import { CodeTicker } from './components/CodeTicker';
import { ErrorBanner } from './components/ErrorBanner';
import {
  FlowerCanvas,
  type FlowerCanvasHandle,
  type FlowerCanvasProps,
} from './components/FlowerCanvas';
import { PhaseBar } from './components/PhaseBar';
import { SnapshotModal } from './components/SnapshotModal';
import { StudioPanel } from './components/StudioPanel';
import { ViewerOverlay } from './components/ViewerOverlay';
import {
  CAMERA_UNLOCK_PROGRESS,
  type AnimationPhase,
} from './engine/camera-rig';
import type { SceneConfig } from './engine/flower-scene';
import { exportFlowerSnapshot } from './engine/snapshot';
import { getPalettesForFlower } from './flowers/palettes';
import { getFlowerDefinition } from './flowers/registry';
import {
  normalizeBloomCount,
  type BloomCount,
  type FlowerId,
  type PetalFontStyle,
  type WordPackId,
} from './flowers/types';
import { sanitizeCustomWords } from './flowers/word-packs';
import {
  buildShareUrl,
  decodeShareUrl,
  DEFAULT_SHARE_STATE,
  MAX_MESSAGE_LENGTH,
  MAX_SENDER_LENGTH,
  MAX_TITLE_LENGTH,
  type SharePayloadV1,
} from './state/share-url';
import styles from './App.module.css';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';
const COPY_FEEDBACK_MS = 3000;

export interface AppProps {
  initialSearch?: string;
  sceneFactory?: FlowerCanvasProps['sceneFactory'];
}

function getMediaQueryMatch(queryText: string): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(queryText).matches;
}

function useMediaQuery(queryText: string): boolean {
  const [matches, setMatches] = useState<boolean>(() =>
    getMediaQueryMatch(queryText),
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const query = window.matchMedia(queryText);
    const handleChange = () => {
      setMatches(query.matches);
    };
    handleChange();
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', handleChange);
      return () => query.removeEventListener('change', handleChange);
    }
    query.addListener(handleChange);
    return () => query.removeListener(handleChange);
  }, [queryText]);

  return matches;
}

function parseCustomWordsDraft(raw: string): string[] {
  return sanitizeCustomWords(raw.split(/[,\n]+/));
}

function clearShareQueryParam(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) {
    return;
  }
  const url = new URL(window.location.href);
  if (!url.searchParams.has('d')) {
    return;
  }
  url.searchParams.delete('d');
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
}

export function App({ initialSearch, sceneFactory }: AppProps) {
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const isDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY);
  const decodedInitial = useMemo(
    () =>
      decodeShareUrl(
        initialSearch ??
          (typeof window !== 'undefined' ? window.location.search : ''),
      ),
    [initialSearch],
  );

  const canvasRef = useRef<FlowerCanvasHandle | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const snapshotTriggerRef = useRef<HTMLElement | null>(null);

  const [mode, setMode] = useState<'studio' | 'viewer'>(decodedInitial.mode);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [shareState, setShareState] = useState<SharePayloadV1>(
    decodedInitial.state,
  );
  const [customWordsInput, setCustomWordsInput] = useState<string>(
    decodedInitial.state.petalWords?.join(', ') ?? '',
  );
  const [urlError, setUrlError] = useState<string | null>(
    decodedInitial.ok
      ? null
      : (decodedInitial.error ??
          'This shared flower link could not be opened.'),
  );

  const [activePhase, setActivePhase] = useState<AnimationPhase>(
    reducedMotion ? 'quote' : 'stem',
  );
  const [progress, setProgress] = useState<number>(reducedMotion ? 1 : 0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(!reducedMotion);
  const [autoTour, setAutoTour] = useState<boolean>(!reducedMotion);

  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [manualShareUrl, setManualShareUrl] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [snapshotModal, setSnapshotModal] = useState<{
    open: boolean;
    imageDataUrl: string | null;
    filename: string;
  }>({
    open: false,
    imageDataUrl: null,
    filename: 'sunflower-bloom.png',
  });

  useEffect(() => {
    if (reducedMotion) {
      setIsPlaying(false);
      setAutoTour(false);
    }
  }, [reducedMotion]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const parsedCustomWords = useMemo(
    () => parseCustomWordsDraft(customWordsInput),
    [customWordsInput],
  );

  const activeFlower = useMemo(
    () => getFlowerDefinition(shareState.flower),
    [shareState.flower],
  );

  const sceneConfig: SceneConfig = useMemo(
    () => ({
      flowerId: shareState.flower,
      paletteId: shareState.palette,
      bloomCount: normalizeBloomCount(shareState.flower, shareState.bloomCount),
      wordPack: shareState.wordPack,
      customWords:
        shareState.wordPack === 'custom' && parsedCustomWords.length > 0
          ? parsedCustomWords
          : undefined,
      petalFont: shareState.petalFont,
      reducedMotion,
    }),
    [
      shareState.flower,
      shareState.palette,
      shareState.bloomCount,
      shareState.wordPack,
      shareState.petalFont,
      parsedCustomWords,
      reducedMotion,
    ],
  );

  const showViewerSurface = mode === 'viewer' || isPreviewMode;
  const cameraLocked = !reducedMotion && progress < CAMERA_UNLOCK_PROGRESS;

  const clearShareFeedback = useCallback(() => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopyFeedback(null);
    setManualShareUrl(null);
  }, []);

  const handlePhaseChange = useCallback(
    (phase: AnimationPhase, nextProgress: number, nextElapsed: number) => {
      setActivePhase(phase);
      setProgress(nextProgress);
      setElapsedSeconds(nextElapsed);
    },
    [],
  );

  const handleSelectFlower = useCallback(
    (flower: FlowerId) => {
      const defaultPalette = getPalettesForFlower(flower)[0]?.id;
      setShareState((prev) => {
        const nextCount = normalizeBloomCount(flower, prev.bloomCount);
        return {
          ...prev,
          flower,
          palette: defaultPalette,
          bloomCount: nextCount === 1 ? undefined : nextCount,
        };
      });
      clearShareFeedback();
    },
    [clearShareFeedback],
  );

  const handleSelectBloomCount = useCallback(
    (count: BloomCount) => {
      setShareState((prev) => {
        const nextCount = normalizeBloomCount(prev.flower, count);
        return {
          ...prev,
          bloomCount: nextCount === 1 ? undefined : nextCount,
        };
      });
      clearShareFeedback();
    },
    [clearShareFeedback],
  );

  const handleSelectPalette = useCallback(
    (paletteId: string) => {
      setShareState((prev) => ({ ...prev, palette: paletteId }));
      clearShareFeedback();
    },
    [clearShareFeedback],
  );

  const handleSelectWordPack = useCallback(
    (wordPack: WordPackId) => {
      setShareState((prev) => ({ ...prev, wordPack }));
      clearShareFeedback();
    },
    [clearShareFeedback],
  );

  const handleCustomWordsChange = useCallback(
    (value: string) => {
      setCustomWordsInput(value);
      const nextWords = parseCustomWordsDraft(value);
      setShareState((prev) => ({
        ...prev,
        petalWords: nextWords.length > 0 ? nextWords : undefined,
      }));
      clearShareFeedback();
    },
    [clearShareFeedback],
  );

  const handleSelectPetalFont = useCallback(
    (petalFont: PetalFontStyle) => {
      setShareState((prev) => ({ ...prev, petalFont }));
      clearShareFeedback();
    },
    [clearShareFeedback],
  );

  const handleTitleChange = useCallback(
    (value: string) => {
      const next = value.slice(0, MAX_TITLE_LENGTH);
      setShareState((prev) => ({
        ...prev,
        title: next.length > 0 ? next : undefined,
      }));
      clearShareFeedback();
    },
    [clearShareFeedback],
  );

  const handleMessageChange = useCallback(
    (value: string) => {
      const next = value.slice(0, MAX_MESSAGE_LENGTH);
      setShareState((prev) => ({
        ...prev,
        message: next.length > 0 ? next : undefined,
      }));
      clearShareFeedback();
    },
    [clearShareFeedback],
  );

  const handleSenderChange = useCallback(
    (value: string) => {
      const next = value.slice(0, MAX_SENDER_LENGTH);
      setShareState((prev) => ({
        ...prev,
        sender: next.length > 0 ? next : undefined,
      }));
      clearShareFeedback();
    },
    [clearShareFeedback],
  );

  const handleToggleShowCode = useCallback(() => {
    setShareState((prev) => ({ ...prev, showCode: !prev.showCode }));
    clearShareFeedback();
  }, [clearShareFeedback]);

  const handleTogglePlay = useCallback(() => {
    if (reducedMotion) {
      setIsPlaying(false);
      canvasRef.current?.setPlaying(false);
      return;
    }
    const next = !isPlaying;
    setIsPlaying(next);
    canvasRef.current?.setPlaying(next);
  }, [isPlaying, reducedMotion]);

  const handleReplay = useCallback(() => {
    canvasRef.current?.replay();
    if (reducedMotion) {
      setIsPlaying(false);
      return;
    }
    setIsPlaying(true);
  }, [reducedMotion]);

  const handleSeekPhase = useCallback((phase: AnimationPhase) => {
    canvasRef.current?.seekPhase(phase);
  }, []);

  const handleToggleAutoTour = useCallback(() => {
    if (reducedMotion) {
      setAutoTour(false);
      canvasRef.current?.setAutoTour(false);
      return;
    }
    const next = !autoTour;
    setAutoTour(next);
    canvasRef.current?.setAutoTour(next);
  }, [autoTour, reducedMotion]);

  const handleZoomIn = useCallback(() => {
    canvasRef.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    canvasRef.current?.zoomOut();
  }, []);

  const handleResetView = useCallback(() => {
    canvasRef.current?.resetView();
  }, []);

  const handleTogglePreview = useCallback(() => {
    setIsPreviewMode((prev) => !prev);
  }, []);

  const handleCreateOwnOrBack = useCallback(() => {
    if (isPreviewMode) {
      setIsPreviewMode(false);
      return;
    }
    clearShareQueryParam();
    setMode('studio');
    setUrlError(null);
  }, [isPreviewMode]);

  const handleLoadDefaultSunflower = useCallback(() => {
    clearShareQueryParam();
    setShareState({ ...DEFAULT_SHARE_STATE });
    setCustomWordsInput('');
    setUrlError(null);
    setMode('studio');
    setIsPreviewMode(false);
    clearShareFeedback();
    setExportError(null);
  }, [clearShareFeedback]);

  const handleCopyShareLink = useCallback(async () => {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const url = buildShareUrl(baseUrl, {
      ...shareState,
      petalWords:
        shareState.wordPack === 'custom' && parsedCustomWords.length > 0
          ? parsedCustomWords
          : undefined,
    });

    clearShareFeedback();

    const clipboard = navigator.clipboard;
    if (!clipboard || typeof clipboard.writeText !== 'function') {
      setManualShareUrl(url);
      return;
    }

    try {
      await clipboard.writeText(url);
      setCopyFeedback('Link copied to clipboard.');
      copyTimerRef.current = window.setTimeout(() => {
        setCopyFeedback(null);
        copyTimerRef.current = null;
      }, COPY_FEEDBACK_MS);
    } catch {
      setManualShareUrl(url);
    }
  }, [clearShareFeedback, parsedCustomWords, shareState]);

  const handleDownloadPng = useCallback(async () => {
    const rawDataUrl = canvasRef.current?.captureCanvasDataUrl();
    if (!rawDataUrl) {
      setExportError(
        'Could not capture the 3D scene yet. Wait for the flower to finish rendering and try again.',
      );
      return;
    }

    snapshotTriggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setExportError(null);
    setIsExporting(true);
    try {
      const result = await exportFlowerSnapshot(
        rawDataUrl,
        {
          title: shareState.title,
          message: shareState.message,
          sender: shareState.sender,
        },
        { flowerName: activeFlower.name },
      );

      if (!result.downloadTriggered) {
        setSnapshotModal({
          open: true,
          imageDataUrl: result.dataUrl,
          filename: result.filename,
        });
      }
    } catch {
      setExportError(
        'PNG export failed on this device. Please try again after reloading.',
      );
    } finally {
      setIsExporting(false);
    }
  }, [activeFlower.name, shareState.message, shareState.sender, shareState.title]);

  const handleCloseSnapshotModal = useCallback(() => {
    setSnapshotModal((prev) => ({
      ...prev,
      open: false,
    }));
  }, []);

  const codeTickerElement = (
    <CodeTicker
      visible={shareState.showCode}
      flowerName={activeFlower.name}
      codeLines={activeFlower.codeLines}
      progress={progress}
    />
  );

  const errorBannerElement = urlError ? (
    <ErrorBanner
      message={urlError}
      actionLabel="Load Default Sunflower"
      onAction={handleLoadDefaultSunflower}
      onDismiss={() => setUrlError(null)}
    />
  ) : null;

  return (
    <main
      className={showViewerSurface ? styles.viewerShell : styles.studioShell}
    >
      {!showViewerSurface && !isDesktop && errorBannerElement ? (
        <div className={styles.mobileErrorSlot}>{errorBannerElement}</div>
      ) : null}

      <div
        className={showViewerSurface ? styles.viewerStage : styles.stageColumn}
      >
        {showViewerSurface ? (
          <h1 className={styles.srOnly}>{activeFlower.name}</h1>
        ) : null}

        <FlowerCanvas
          ref={canvasRef}
          config={sceneConfig}
          cameraLocked={cameraLocked}
          sceneFactory={sceneFactory}
          onPhaseChange={handlePhaseChange}
          onPlayingChange={setIsPlaying}
          onAutoTourChange={setAutoTour}
          ariaLabel={`Interactive 3D ${activeFlower.name.toLowerCase()} word animation`}
        />

        <div className={styles.stageTopOverlay}>
          {isDesktop ? errorBannerElement : null}
          <CanvasToolbar
            isPlaying={isPlaying}
            autoTour={autoTour}
            reducedMotion={reducedMotion}
            cameraLocked={cameraLocked}
            isViewerPreview={isPreviewMode}
            showPreviewToggle={mode === 'studio'}
            onTogglePlay={handleTogglePlay}
            onReplay={handleReplay}
            onToggleAutoTour={handleToggleAutoTour}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onResetView={handleResetView}
            onTogglePreview={handleTogglePreview}
          />
        </div>

        {showViewerSurface ? (
          <div className={styles.viewerBottomDock}>
            {shareState.showCode ? (
              <div className={styles.viewerTickerWrap}>{codeTickerElement}</div>
            ) : null}
            <ViewerOverlay
              title={shareState.title}
              message={shareState.message}
              sender={shareState.sender}
              visibleQuote={activePhase === 'quote' || reducedMotion}
              isPreviewMode={isPreviewMode}
              isExporting={isExporting}
              onDownloadPng={() => {
                void handleDownloadPng();
              }}
              onCreateOwn={handleCreateOwnOrBack}
            />
            {exportError ? (
              <ErrorBanner
                message={exportError}
                onDismiss={() => setExportError(null)}
              />
            ) : null}
            <div className={styles.viewerPhaseWrap}>
              <PhaseBar
                activePhase={activePhase}
                progress={progress}
                elapsedSeconds={elapsedSeconds}
                onSeekPhase={handleSeekPhase}
              />
            </div>
          </div>
        ) : (
          <div className={styles.stageBottomDock}>
            {shareState.showCode && isDesktop ? (
              <div className={styles.desktopTickerDock}>
                {codeTickerElement}
              </div>
            ) : null}
            <PhaseBar
              activePhase={activePhase}
              progress={progress}
              elapsedSeconds={elapsedSeconds}
              onSeekPhase={handleSeekPhase}
            />
          </div>
        )}
      </div>

      {!showViewerSurface && shareState.showCode && !isDesktop ? (
        <div className={styles.mobileTickerDock}>{codeTickerElement}</div>
      ) : null}

      {!showViewerSurface ? (
        <StudioPanel
          isDesktop={isDesktop}
          state={shareState}
          customWordsInput={customWordsInput}
          customWordsCount={parsedCustomWords.length}
          copyFeedback={copyFeedback}
          manualShareUrl={manualShareUrl}
          exportError={exportError}
          isExporting={isExporting}
          onSelectFlower={handleSelectFlower}
          onSelectBloomCount={handleSelectBloomCount}
          onSelectPalette={handleSelectPalette}
          onSelectWordPack={handleSelectWordPack}
          onCustomWordsChange={handleCustomWordsChange}
          onSelectPetalFont={handleSelectPetalFont}
          onTitleChange={handleTitleChange}
          onMessageChange={handleMessageChange}
          onSenderChange={handleSenderChange}
          onToggleShowCode={handleToggleShowCode}
          onCopyShareLink={() => {
            void handleCopyShareLink();
          }}
          onDownloadPng={() => {
            void handleDownloadPng();
          }}
        />
      ) : null}

      <SnapshotModal
        open={snapshotModal.open}
        imageDataUrl={snapshotModal.imageDataUrl}
        filename={snapshotModal.filename}
        returnFocusRef={snapshotTriggerRef}
        onClose={handleCloseSnapshotModal}
      />
    </main>
  );
}
