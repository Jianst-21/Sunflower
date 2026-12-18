import styles from './CanvasStage.module.css';

export interface CodeTickerProps {
  visible: boolean;
  flowerName: string;
  codeLines: readonly string[];
  progress: number;
}

const FULL_REVEAL_PROGRESS = 0.85;

function getVisibleLineCount(total: number, progress: number): number {
  if (total <= 0) {
    return 0;
  }
  const safeProgress = Number.isFinite(progress)
    ? Math.min(1, Math.max(0, progress))
    : 0;
  const ratio = Math.min(1, safeProgress / FULL_REVEAL_PROGRESS);
  const minimumLines = Math.min(2, total);
  return Math.min(
    total,
    Math.max(minimumLines, Math.ceil(minimumLines + (total - minimumLines) * ratio)),
  );
}

export function CodeTicker({
  visible,
  flowerName,
  codeLines,
  progress,
}: CodeTickerProps) {
  if (!visible) {
    return null;
  }

  const visibleCount = getVisibleLineCount(codeLines.length, progress);
  const shownLines = codeLines.slice(0, visibleCount);

  return (
    <section
      className={styles.codeTicker}
      aria-label={`${flowerName} procedural code`}
    >
      <div className={styles.codeHeader}>
        <span className={styles.codeTitle}>{flowerName} code</span>
        <span className={styles.codeCount}>
          {visibleCount} / {codeLines.length}
        </span>
      </div>

      <div
        className={styles.codeScroll}
        tabIndex={0}
        role="region"
        aria-label={`${flowerName} procedural code lines`}
      >
        {shownLines.length === 0 ? (
          <p className={styles.codeEmpty}>No procedural lines available.</p>
        ) : (
          <ol className={styles.codeList}>
            {shownLines.map((line, index) => (
              <li key={index} className={styles.codeLine}>
                <span className={styles.lineNumber} aria-hidden="true">
                  {index + 1}
                </span>
                <code className={styles.lineText}>{line}</code>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
