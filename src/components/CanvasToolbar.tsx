import styles from './CanvasStage.module.css';

export interface CanvasToolbarProps {
  isPlaying: boolean;
  autoTour: boolean;
  reducedMotion?: boolean;
  cameraLocked?: boolean;
  isViewerPreview: boolean;
  showPreviewToggle: boolean;
  onTogglePlay: () => void;
  onReplay: () => void;
  onToggleAutoTour: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onTogglePreview?: () => void;
}

export function CanvasToolbar({
  isPlaying,
  autoTour,
  reducedMotion = false,
  cameraLocked = false,
  isViewerPreview,
  showPreviewToggle,
  onTogglePlay,
  onReplay,
  onToggleAutoTour,
  onZoomIn,
  onZoomOut,
  onResetView,
  onTogglePreview,
}: CanvasToolbarProps) {
  const effectivePlaying = reducedMotion ? false : isPlaying;
  const effectiveAutoTour = reducedMotion ? false : autoTour;
  const playText = effectivePlaying ? 'Pause' : 'Play';
  const playLabel = effectivePlaying ? 'Pause animation' : 'Play animation';
  const previewText = isViewerPreview ? 'Exit Preview' : 'Preview';
  const previewLabel = isViewerPreview ? 'Exit preview' : 'Preview recipient';
  const lockHint = 'Unlocks after bloom finishes';

  return (
    <div
      className={styles.toolbar}
      role="toolbar"
      aria-label="Canvas controls"
    >
      <div className={styles.toolbarGroup}>
        <button
          type="button"
          className={styles.toolbarButton}
          aria-label={playLabel}
          aria-pressed={effectivePlaying}
          title={playLabel}
          disabled={reducedMotion}
          onClick={onTogglePlay}
        >
          {playText}
        </button>

        <button
          type="button"
          className={styles.toolbarButton}
          aria-label="Replay bloom"
          title="Replay bloom"
          onClick={onReplay}
        >
          Replay
        </button>

        <button
          type="button"
          className={styles.toolbarButton}
          aria-label="Reset view"
          title={cameraLocked ? lockHint : 'Reset view'}
          disabled={cameraLocked}
          onClick={onResetView}
        >
          Reset View
        </button>
      </div>

      <span
        className={`${styles.toolbarDivider} ${styles.desktopZoomControl}`}
        aria-hidden="true"
      />

      <div className={styles.toolbarGroup}>
        <button
          type="button"
          className={styles.toolbarButton}
          aria-label="Auto-tour camera"
          aria-pressed={effectiveAutoTour}
          title={cameraLocked ? lockHint : 'Auto-tour camera'}
          disabled={reducedMotion || cameraLocked}
          onClick={onToggleAutoTour}
        >
          Auto-Tour
        </button>

        <button
          type="button"
          className={`${styles.toolbarButton} ${styles.desktopZoomControl}`}
          aria-label="Zoom in"
          title={cameraLocked ? lockHint : 'Zoom in'}
          disabled={cameraLocked}
          onClick={onZoomIn}
        >
          Zoom In
        </button>

        <button
          type="button"
          className={`${styles.toolbarButton} ${styles.desktopZoomControl}`}
          aria-label="Zoom out"
          title={cameraLocked ? lockHint : 'Zoom out'}
          disabled={cameraLocked}
          onClick={onZoomOut}
        >
          Zoom Out
        </button>

        {showPreviewToggle ? (
          <button
            type="button"
            className={styles.toolbarButton}
            aria-label={previewLabel}
            aria-pressed={isViewerPreview}
            title={previewLabel}
            onClick={onTogglePreview}
          >
            {previewText}
          </button>
        ) : null}
      </div>
    </div>
  );
}
