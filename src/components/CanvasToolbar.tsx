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

const ICON_PROPS = {
  className: styles.toolbarIcon,
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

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
  const playLabel = effectivePlaying ? 'Pause animation' : 'Play animation';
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
          <svg {...ICON_PROPS}>
            {effectivePlaying ? (
              <>
                <line x1="7" y1="4.75" x2="7" y2="15.25" />
                <line x1="13" y1="4.75" x2="13" y2="15.25" />
              </>
            ) : (
              <polygon points="6.5 4.75 15 10 6.5 15.25" />
            )}
          </svg>
        </button>

        <button
          type="button"
          className={styles.toolbarButton}
          aria-label="Replay bloom"
          title="Replay bloom"
          onClick={onReplay}
        >
          <svg {...ICON_PROPS}>
            <path d="M4.5 10a5.5 5.5 0 1 1 1.6 3.9" />
            <polyline points="4.5 6.2 4.5 10.2 8.5 10.2" />
          </svg>
        </button>

        <button
          type="button"
          className={styles.toolbarButton}
          aria-label="Reset view"
          title={cameraLocked ? lockHint : 'Reset view'}
          disabled={cameraLocked}
          onClick={onResetView}
        >
          <svg {...ICON_PROPS}>
            <path d="M3.75 7.5V4.75a1 1 0 0 1 1-1H7.5" />
            <path d="M12.5 3.75h2.75a1 1 0 0 1 1 1V7.5" />
            <path d="M16.25 12.5v2.75a1 1 0 0 1-1 1H12.5" />
            <path d="M7.5 16.25H4.75a1 1 0 0 1-1-1V12.5" />
            <circle cx="10" cy="10" r="1.5" />
          </svg>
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
          <svg {...ICON_PROPS}>
            <ellipse
              cx="10"
              cy="10"
              rx="6.75"
              ry="3.75"
              transform="rotate(-20 10 10)"
            />
            <circle cx="10" cy="10" r="1.75" />
          </svg>
        </button>

        <button
          type="button"
          className={`${styles.toolbarButton} ${styles.desktopZoomControl}`}
          aria-label="Zoom in"
          title={cameraLocked ? lockHint : 'Zoom in'}
          disabled={cameraLocked}
          onClick={onZoomIn}
        >
          <svg {...ICON_PROPS}>
            <line x1="10" y1="4.75" x2="10" y2="15.25" />
            <line x1="4.75" y1="10" x2="15.25" y2="10" />
          </svg>
        </button>

        <button
          type="button"
          className={`${styles.toolbarButton} ${styles.desktopZoomControl}`}
          aria-label="Zoom out"
          title={cameraLocked ? lockHint : 'Zoom out'}
          disabled={cameraLocked}
          onClick={onZoomOut}
        >
          <svg {...ICON_PROPS}>
            <line x1="4.75" y1="10" x2="15.25" y2="10" />
          </svg>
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
            <svg {...ICON_PROPS}>
              <path d="M2.5 10s2.8-4.75 7.5-4.75S17.5 10 17.5 10s-2.8 4.75-7.5 4.75S2.5 10 2.5 10Z" />
              <circle cx="10" cy="10" r="2.25" />
              {isViewerPreview ? (
                <line x1="4.25" y1="15.75" x2="15.75" y2="4.25" />
              ) : null}
            </svg>
          </button>
        ) : null}
      </div>
    </div>
  );
}
