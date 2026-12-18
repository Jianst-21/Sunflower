import { hasGreetingText } from '../state/share-url';
import styles from '../App.module.css';

export interface ViewerOverlayProps {
  title?: string;
  message?: string;
  sender?: string;
  visibleQuote: boolean;
  isPreviewMode: boolean;
  isExporting: boolean;
  onDownloadPng: () => void;
  onCreateOwn: () => void;
}

export function ViewerOverlay({
  title,
  message,
  sender,
  visibleQuote,
  isPreviewMode,
  isExporting,
  onDownloadPng,
  onCreateOwn,
}: ViewerOverlayProps) {
  const showQuoteCard =
    visibleQuote && hasGreetingText({ title, message, sender });
  const trimmedTitle = title?.trim() ?? '';
  const trimmedMessage = message?.trim() ?? '';
  const trimmedSender = sender?.trim() ?? '';

  return (
    <div className={styles.viewerOverlay}>
      {showQuoteCard ? (
        <section
          className={styles.viewerQuote}
          aria-label="Greeting message"
        >
          {trimmedTitle ? (
            <h2 className={styles.quoteTitle}>{trimmedTitle}</h2>
          ) : null}
          {trimmedMessage ? (
            <p className={styles.quoteMessage}>{trimmedMessage}</p>
          ) : null}
          {trimmedSender ? (
            <p className={styles.quoteSender}>{trimmedSender}</p>
          ) : null}
        </section>
      ) : null}

      <div className={styles.viewerActions}>
        <button
          type="button"
          className={styles.viewerSecondaryButton}
          disabled={isExporting}
          onClick={onDownloadPng}
        >
          {isExporting ? 'Saving PNG...' : 'Download PNG'}
        </button>
        <button
          type="button"
          className={styles.viewerPrimaryButton}
          onClick={onCreateOwn}
        >
          {isPreviewMode ? 'Back to Studio' : 'Create Your Own'}
        </button>
      </div>
    </div>
  );
}
