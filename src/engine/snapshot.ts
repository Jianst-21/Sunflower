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
  const title = quote.title?.trim() ?? '';
  const message = quote.message?.trim() ?? '';
  const sender = quote.sender?.trim() ?? '';
  const hasQuote = title.length > 0 || message.length > 0 || sender.length > 0;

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

  if (!hasQuote) {
    return outCanvas.toDataURL('image/png');
  }

  const paddingX = Math.max(28, Math.round(width * 0.08));
  const paddingBottom = Math.max(28, Math.round(height * 0.065));
  const maxTextWidth = Math.max(120, width - paddingX * 2);

  const titleSize = Math.round(Math.min(44, Math.max(22, width * 0.036)));
  const messageSize = Math.round(Math.min(28, Math.max(16, width * 0.023)));
  const senderSize = Math.round(Math.min(22, Math.max(13, width * 0.018)));

  const titleLineHeight = Math.round(titleSize * 1.25);
  const messageLineHeight = Math.round(messageSize * 1.45);
  const senderLineHeight = Math.round(senderSize * 1.35);

  ctx.font = `600 ${titleSize}px ${EDITORIAL_FONT_STACK}`;
  const titleLines = title ? wrapTextLines(ctx, title, maxTextWidth) : [];

  ctx.font = `400 ${messageSize}px ${EDITORIAL_FONT_STACK}`;
  const messageLines = message ? wrapTextLines(ctx, message, maxTextWidth) : [];

  ctx.font = `400 ${senderSize}px ${EDITORIAL_FONT_STACK}`;
  const senderLines = sender ? wrapTextLines(ctx, sender, maxTextWidth) : [];

  const titleGap = titleLines.length > 0 && messageLines.length > 0 ? 10 : 0;
  const senderGap =
    senderLines.length > 0 && (titleLines.length > 0 || messageLines.length > 0)
      ? 12
      : 0;

  const blockHeight =
    titleLines.length * titleLineHeight +
    titleGap +
    messageLines.length * messageLineHeight +
    senderGap +
    senderLines.length * senderLineHeight;

  const scrimHeight = Math.min(height, blockHeight + paddingBottom + Math.round(height * 0.14));
  const scrimStartY = Math.max(0, height - scrimHeight);
  const scrim = ctx.createLinearGradient(0, scrimStartY, 0, height);
  scrim.addColorStop(0, 'rgba(11, 12, 14, 0)');
  scrim.addColorStop(0.55, 'rgba(11, 12, 14, 0.72)');
  scrim.addColorStop(1, 'rgba(11, 12, 14, 0.88)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, scrimStartY, width, height - scrimStartY);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const centerX = width * 0.5;
  let cursorY = Math.max(paddingBottom, height - paddingBottom - blockHeight);

  if (titleLines.length > 0) {
    ctx.font = `600 ${titleSize}px ${EDITORIAL_FONT_STACK}`;
    ctx.fillStyle = QUOTE_PRIMARY_HEX;
    for (const line of titleLines) {
      ctx.fillText(line, centerX, cursorY);
      cursorY += titleLineHeight;
    }
    cursorY += titleGap;
  }

  if (messageLines.length > 0) {
    ctx.font = `400 ${messageSize}px ${EDITORIAL_FONT_STACK}`;
    ctx.fillStyle = QUOTE_PRIMARY_HEX;
    for (const line of messageLines) {
      ctx.fillText(line, centerX, cursorY);
      cursorY += messageLineHeight;
    }
    cursorY += senderGap;
  }

  if (senderLines.length > 0) {
    ctx.font = `400 ${senderSize}px ${EDITORIAL_FONT_STACK}`;
    ctx.fillStyle = QUOTE_MUTED_HEX;
    for (const line of senderLines) {
      ctx.fillText(line, centerX, cursorY);
      cursorY += senderLineHeight;
    }
  }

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
