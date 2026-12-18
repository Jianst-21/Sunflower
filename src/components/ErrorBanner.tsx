import styles from '../App.module.css';

export interface ErrorBannerProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}

export function ErrorBanner({
  message,
  actionLabel,
  onAction,
  onDismiss,
}: ErrorBannerProps) {
  return (
    <div className={styles.errorBanner} role="alert">
      <div className={styles.errorBannerBody}>
        <svg
          className={styles.errorBannerIcon}
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10 3.25 17.25 16H2.75L10 3.25Z" />
          <line x1="10" y1="8.25" x2="10" y2="11.75" />
          <circle cx="10" cy="14" r="0.6" fill="currentColor" stroke="none" />
        </svg>
        <p className={styles.errorBannerText}>{message}</p>
      </div>

      {(actionLabel && onAction) || onDismiss ? (
        <div className={styles.errorBannerActions}>
          {actionLabel && onAction ? (
            <button
              type="button"
              className={styles.errorBannerAction}
              onClick={onAction}
            >
              {actionLabel}
            </button>
          ) : null}
          {onDismiss ? (
            <button
              type="button"
              className={styles.errorBannerDismiss}
              onClick={onDismiss}
            >
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
