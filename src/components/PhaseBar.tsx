import type { AnimationPhase } from '../engine/camera-rig';
import styles from './CanvasStage.module.css';

export interface PhaseBarProps {
  activePhase: AnimationPhase;
  progress: number;
  elapsedSeconds: number;
  onSeekPhase: (phase: AnimationPhase) => void;
}

const PHASE_STEPS: ReadonlyArray<{ id: AnimationPhase; label: string }> = [
  { id: 'stem', label: 'Stem' },
  { id: 'bud', label: 'Bud' },
  { id: 'bloom', label: 'Bloom' },
  { id: 'quote', label: 'Quote' },
];

function getTotalSeconds(seconds: number): number {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return Math.floor(safeSeconds);
}

function formatElapsedTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const remainder = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export function PhaseBar({
  activePhase,
  progress,
  elapsedSeconds,
  onSeekPhase,
}: PhaseBarProps) {
  const safeProgress = Number.isFinite(progress)
    ? Math.min(1, Math.max(0, progress))
    : 0;
  const totalSeconds = getTotalSeconds(elapsedSeconds);

  return (
    <nav className={styles.phaseBar} aria-label="Animation phases">
      <div
        className={styles.phaseTrack}
        role="progressbar"
        aria-label="Bloom progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(safeProgress * 100)}
      >
        <div
          className={styles.phaseFill}
          data-testid="phase-progress-fill"
          style={{ transform: `scaleX(${safeProgress})` }}
        />
      </div>

      <div className={styles.phaseRow}>
        <div className={styles.phaseSteps}>
          {PHASE_STEPS.map((step) => {
            const isActive = step.id === activePhase;
            return (
              <button
                key={step.id}
                type="button"
                className={styles.phaseStep}
                aria-current={isActive ? 'step' : undefined}
                onClick={() => onSeekPhase(step.id)}
              >
                {step.label}
              </button>
            );
          })}
        </div>

        <time
          className={styles.phaseTimer}
          dateTime={`PT${totalSeconds}S`}
        >
          <span className={styles.srOnly}>Elapsed time </span>
          {formatElapsedTime(totalSeconds)}
        </time>
      </div>
    </nav>
  );
}
