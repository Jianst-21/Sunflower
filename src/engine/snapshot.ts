import { clamp } from '../core/math';

export interface SnapshotQuote {
  title?: string;
  message?: string;
  sender?: string;
}

export interface SnapshotResult {
  dataUrl: string;
  downloadTriggered: boolean;
  filename: string;
}

export interface ExportSnapshotOptions {
  flowerName?: string;
  userAgent?: string;
  triggerDownload?: (dataUrl: string, filename: string) => boolean;
}

const BACKDROP_HEX = '#0B0C0E';
const QUOTE_PRIMARY_HEX = '#F4F1EA';
const QUOTE_MUTED_HEX = '#A6A299';
const EDITORIAL_FONT_STACK = 'Fraunces, Georgia, serif';

const IN_APP_BROWSER_PATTERN =
  /Instagram|FBAN|FBAV|WhatsApp|Line\/|TikTok|BytedanceWebview|WebView|;\s*wv\)/i;

export function isInAppBrowser(userAgent?: string): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return IN_APP_BROWSER_PATTERN.test(ua);
}

function buildSnapshotFilename(flowerName?: string): string {
  const rawSlug = (flowerName ?? 'sunflower')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!rawSlug || rawSlug === 'sunflower') {
    return 'sunflower-bloom.png';
  }
  return `sunflower-${rawSlug}.png`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode snapshot frame.'));
    img.src = src;
  });
}

function breakLongToken(
  ctx: CanvasRenderingContext2D,
  token: string,
  maxWidth: number,
): string[] {
  const segments: string[] = [];
  let current = '';

  for (const char of token) {
    const candidate = current + char;
    if (current.length > 0 && ctx.measureText(candidate).width > maxWidth) {
      segments.push(current);
      current = char;
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) {
    segments.push(current);
  }
  return segments;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      continue;
    }

    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
        current = '';
      }

      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        const chunks = breakLongToken(ctx, word, maxWidth);
        lines.push(...chunks.slice(0, -1));
        current = chunks[chunks.length - 1] ?? '';
      }
    }

    if (current) {
      lines.push(current);
    }
  }

  return lines;
}

function truncateLineWithEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  const ellipsis = '...';
  const cleaned = text.trimEnd();
  if (ctx.measureText(`${cleaned}${ellipsis}`).width <= maxWidth) {
    return `${cleaned}${ellipsis}`;
  }
  if (ctx.measureText(ellipsis).width > maxWidth) {
    return ellipsis;
  }

  const chars = Array.from(cleaned);
  while (
    chars.length > 0 &&
    ctx.measureText(`${chars.join('').trimEnd()}${ellipsis}`).width > maxWidth
  ) {
    chars.pop();
  }
  return `${chars.join('').trimEnd()}${ellipsis}`;
}

function clampLines(
  ctx: CanvasRenderingContext2D,
  lines: readonly string[],
  maxLines: number,
  maxWidth: number,
): string[] {
  if (maxLines <= 0 || lines.length === 0) {
    return [];
  }
  if (lines.length <= maxLines) {
    return [...lines];
  }
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = truncateLineWithEllipsis(ctx, kept[maxLines - 1], maxWidth);
  return kept;
}

function drawQuoteOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  quote: SnapshotQuote,
): void {
  if (width <= 0 || height <= 0) {
    return;
  }

  const title = quote.title?.trim() ?? '';
  const message = quote.message?.trim() ?? '';
  const sender = quote.sender?.trim() ?? '';
  if (!title && !message && !sender) {
    return;
  }

  const maxQuoteHeight = Math.round(height * 0.45);
  const paddingX = Math.max(12, Math.min(Math.round(width * 0.08), 96));
  const paddingBottom = Math.max(10, Math.min(Math.round(height * 0.05), 64));
  const maxTextWidth = Math.max(80, width - paddingX * 2);
  const availableTextHeight = Math.max(0, maxQuoteHeight - paddingBottom);
  if (availableTextHeight <= 0) {
    return;
  }

  const scaleRef = Math.min(width, height);
  const titleSize = Math.round(clamp(scaleRef * 0.045, 12, 44));
  const messageSize = Math.round(clamp(scaleRef * 0.03, 10, 28));
  const senderSize = Math.round(clamp(scaleRef * 0.025, 9, 22));

  const titleLineHeight = Math.round(titleSize * 1.2);
  const messageLineHeight = Math.round(messageSize * 1.35);
  const senderLineHeight = Math.round(senderSize * 1.25);

  const titleGap = Math.max(4, Math.round(messageSize * 0.35));
  const senderGap = Math.max(4, Math.round(senderSize * 0.5));

  ctx.font = `600 ${titleSize}px ${EDITORIAL_FONT_STACK}`;
  const rawTitleLines = title ? wrapTextLines(ctx, title, maxTextWidth) : [];

  ctx.font = `400 ${messageSize}px ${EDITORIAL_FONT_STACK}`;
  const rawMessageLines = message ? wrapTextLines(ctx, message, maxTextWidth) : [];

  ctx.font = `400 ${senderSize}px ${EDITORIAL_FONT_STACK}`;
  const rawSenderLines = sender ? wrapTextLines(ctx, sender, maxTextWidth) : [];

  const finalSenderLines =
    rawSenderLines.length > 0 && senderLineHeight <= availableTextHeight
      ? clampLines(ctx, rawSenderLines, 1, maxTextWidth)
      : [];

  const reserveSender = finalSenderLines.length > 0;
  const senderCost = reserveSender ? senderLineHeight : 0;

  let maxTitleLines = 0;
  if (rawTitleLines.length > 0) {
    for (
      let candidate = Math.min(2, rawTitleLines.length);
      candidate >= 1;
      candidate -= 1
    ) {
      const gap = reserveSender ? senderGap : 0;
      if (candidate * titleLineHeight + gap + senderCost <= availableTextHeight) {
        maxTitleLines = candidate;
        break;
      }
    }
  }

  ctx.font = `600 ${titleSize}px ${EDITORIAL_FONT_STACK}`;
  const finalTitleLines = clampLines(ctx, rawTitleLines, maxTitleLines, maxTextWidth);

  const titleHeight = finalTitleLines.length * titleLineHeight;
  const gapBeforeMessage = finalTitleLines.length > 0 ? titleGap : 0;
  const gapAfterMessage = reserveSender ? senderGap : 0;
  const messageBudget =
    rawMessageLines.length > 0
      ? availableTextHeight - titleHeight - senderCost - gapBeforeMessage - gapAfterMessage
      : 0;
  const maxMessageLines =
    messageBudget >= messageLineHeight
      ? Math.floor(messageBudget / messageLineHeight)
      : 0;

  ctx.font = `400 ${messageSize}px ${EDITORIAL_FONT_STACK}`;
  const finalMessageLines = clampLines(
    ctx,
    rawMessageLines,
    maxMessageLines,
    maxTextWidth,
  );

  if (
    finalTitleLines.length === 0 &&
    finalMessageLines.length === 0 &&
    finalSenderLines.length === 0
  ) {
    return;
  }

  const finalTitleGap =
    finalTitleLines.length > 0 && finalMessageLines.length > 0 ? titleGap : 0;
  const finalSenderGap =
    finalSenderLines.length > 0 &&
    (finalTitleLines.length > 0 || finalMessageLines.length > 0)
      ? senderGap
      : 0;

  const blockHeight =
    finalTitleLines.length * titleLineHeight +
    finalTitleGap +
    finalMessageLines.length * messageLineHeight +
    finalSenderGap +
    finalSenderLines.length * senderLineHeight;

  const fadeHeadroom = Math.round(height * 0.08);
  const scrimHeight = Math.min(
    maxQuoteHeight,
    blockHeight + paddingBottom + fadeHeadroom,
  );
  const scrimStartY = Math.max(height - maxQuoteHeight, height - scrimHeight);
  const scrim = ctx.createLinearGradient(0, scrimStartY, 0, height);
  scrim.addColorStop(0, 'rgba(11, 12, 14, 0)');
  scrim.addColorStop(0.55, 'rgba(11, 12, 14, 0.72)');
  scrim.addColorStop(1, 'rgba(11, 12, 14, 0.88)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, scrimStartY, width, height - scrimStartY);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const centerX = width * 0.5;
  let cursorY = Math.max(height - maxQuoteHeight, height - paddingBottom - blockHeight);

  if (finalTitleLines.length > 0) {
    ctx.font = `600 ${titleSize}px ${EDITORIAL_FONT_STACK}`;
    ctx.fillStyle = QUOTE_PRIMARY_HEX;
    for (const line of finalTitleLines) {
      ctx.fillText(line, centerX, cursorY);
      cursorY += titleLineHeight;
    }
    cursorY += finalTitleGap;
  }

  if (finalMessageLines.length > 0) {
    ctx.font = `400 ${messageSize}px ${EDITORIAL_FONT_STACK}`;
    ctx.fillStyle = QUOTE_PRIMARY_HEX;
    for (const line of finalMessageLines) {
      ctx.fillText(line, centerX, cursorY);
      cursorY += messageLineHeight;
    }
    cursorY += finalSenderGap;
  }

  if (finalSenderLines.length > 0) {
    ctx.font = `400 ${senderSize}px ${EDITORIAL_FONT_STACK}`;
    ctx.fillStyle = QUOTE_MUTED_HEX;
    for (const line of finalSenderLines) {
      ctx.fillText(line, centerX, cursorY);
      cursorY += senderLineHeight;
    }
  }
}

function defaultTriggerDownload(dataUrl: string, filename: string): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return true;
}

async function compositeSnapshot(
  canvasDataUrl: string,
  quote: SnapshotQuote,
): Promise<string> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(canvasDataUrl);
  } catch {
    return canvasDataUrl;
  }

  const width = img.width > 0 ? img.width : 1200;
  const height = img.height > 0 ? img.height : 1200;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;

  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    return canvasDataUrl;
  }

  ctx.fillStyle = BACKDROP_HEX;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  drawQuoteOverlay(ctx, width, height, quote);

  return outCanvas.toDataURL('image/png');
}

export async function exportFlowerSnapshot(
  canvasDataUrl: string,
  quote: SnapshotQuote,
  options: ExportSnapshotOptions = {},
): Promise<SnapshotResult> {
  const filename = buildSnapshotFilename(options.flowerName);
  const dataUrl = await compositeSnapshot(canvasDataUrl, quote);

  if (isInAppBrowser(options.userAgent)) {
    return { dataUrl, downloadTriggered: false, filename };
  }

  let downloadTriggered = false;
  try {
    const trigger = options.triggerDownload ?? defaultTriggerDownload;
    downloadTriggered = trigger(dataUrl, filename);
  } catch {
    downloadTriggered = false;
  }

  return { dataUrl, downloadTriggered, filename };
}
