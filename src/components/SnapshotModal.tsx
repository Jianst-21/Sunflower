import { useEffect, useId, useRef, type MouseEvent, type RefObject } from 'react';
import styles from '../App.module.css';

export interface SnapshotModalProps {
  open: boolean;
  imageDataUrl: string | null;
  filename: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
}

export function SnapshotModal({
  open,
  imageDataUrl,
  filename,
  returnFocusRef,
  onClose,
}: SnapshotModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const isVisible = open && Boolean(imageDataUrl);

  useEffect(() => {
    if (!isVisible) {
      return;
    }

    previousFocusRef.current =
      returnFocusRef?.current ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);

    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || !dialogRef.current) {
        return;
      }

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) {
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!dialogRef.current.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const restoreTarget = previousFocusRef.current;
      previousFocusRef.current = null;
      if (restoreTarget && restoreTarget.isConnected) {
        restoreTarget.focus();
      }
    };
  }, [isVisible, returnFocusRef]);

  if (!isVisible || !imageDataUrl) {
    return null;
  }

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      onClose();
    }
  };

  return (
    <div className={styles.modalBackdrop} onClick={handleBackdropClick}>
      <div
        ref={dialogRef}
        className={styles.modalDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <div className={styles.modalHeader}>
          <h2 id={titleId} className={styles.modalTitle}>
            Save snapshot
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            className={styles.modalClose}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className={styles.modalImageFrame}>
          <img
            src={imageDataUrl}
            alt="Snapshot of your 3D digital flower"
            className={styles.modalImage}
          />
        </div>

        <p id={descriptionId} className={styles.modalHint}>
          Press and hold the image to save it to your device.
        </p>

        <div className={styles.modalFooter}>
          <a
            href={imageDataUrl}
            download={filename}
            className={styles.modalDownloadLink}
          >
            Download PNG
          </a>
        </div>
      </div>
    </div>
  );
}
