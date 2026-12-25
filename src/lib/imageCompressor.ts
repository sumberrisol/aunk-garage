import type { SiteMediaSlot } from './types';

export interface CompressedImageResult {
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  savingsPercent: number;
}

interface SlotProfile {
  maxWidth: number;
  maxHeight: number;
  targetBytes: number;
  preserveAlpha: boolean;
  startQuality: number;
  minQuality: number;
}

const SLOT_PROFILES: Record<SiteMediaSlot, SlotProfile> = {
  logo: {
    maxWidth: 640,
    maxHeight: 240,
    targetBytes: 180_000,
    preserveAlpha: true,
    startQuality: 0.92,
    minQuality: 0.68,
  },
  heroDyno: {
    maxWidth: 1600,
    maxHeight: 1000,
    targetBytes: 340_000,
    preserveAlpha: false,
    startQuality: 0.88,
    minQuality: 0.62,
  },
  ecuTuning: {
    maxWidth: 1280,
    maxHeight: 960,
    targetBytes: 270_000,
    preserveAlpha: false,
    startQuality: 0.87,
    minQuality: 0.62,
  },
  customMod: {
    maxWidth: 1280,
    maxHeight: 960,
    targetBytes: 270_000,
    preserveAlpha: false,
    startQuality: 0.87,
    minQuality: 0.62,
  },
  engineRebuild: {
    maxWidth: 1280,
    maxHeight: 960,
    targetBytes: 270_000,
    preserveAlpha: false,
    startQuality: 0.87,
    minQuality: 0.62,
  },
  outOfTownCrate: {
    maxWidth: 1280,
    maxHeight: 960,
    targetBytes: 270_000,
    preserveAlpha: false,
    startQuality: 0.87,
    minQuality: 0.62,
  },
};

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const HARD_MAX_BINARY_BYTES = 450_000; // Keeps base64 dataUrl safely under 650 KB & Firestore 1 MB doc limit

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function canEncodeWebP(): boolean {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    return canvas.toDataURL('image/webp', 0.8).startsWith('data:image/webp');
  } catch {
    return false;
  }
}

async function loadImageSource(file: File): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall through to HTMLImageElement
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File gambar tidak dapat dibaca oleh browser.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function computeTargetDimensions(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number
): { width: number; height: number } {
  const ratio = Math.min(1, maxW / srcW, maxH / srcH);
  return {
    width: Math.max(1, Math.round(srcW * ratio)),
    height: Math.max(1, Math.round(srcH * ratio)),
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Compresses an uploaded image file in-browser for crisp, bright web delivery.
 * Prefers WebP for sharp clarity at compact size (preserving alpha for logos).
 */
export async function compressImageForWeb(
  file: File,
  slot: SiteMediaSlot
): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Pilih file gambar yang valid (JPG, PNG, atau WebP).');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran file terlalu besar (maksimal 15 MB sebelum kompresi).');
  }

  const profile = SLOT_PROFILES[slot];
  const webpSupported = canEncodeWebP();
  const preferredMime: 'image/webp' | 'image/jpeg' | 'image/png' = profile.preserveAlpha
    ? webpSupported
      ? 'image/webp'
      : 'image/png'
    : webpSupported
    ? 'image/webp'
    : 'image/jpeg';

  const loaded = await loadImageSource(file);

  try {
    let { width, height } = computeTargetDimensions(
      loaded.width,
      loaded.height,
      profile.maxWidth,
      profile.maxHeight
    );

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar Canvas.');
    }

    const renderToCanvas = (w: number, h: number) => {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      if (!profile.preserveAlpha && preferredMime !== 'image/png') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(loaded.source, 0, 0, w, h);
    };

    renderToCanvas(width, height);

    let quality = profile.startQuality;
    let bestDataUrl = canvas.toDataURL(preferredMime, quality);
    let bestBytes = estimateBase64Bytes(bestDataUrl);
    let bestMime = preferredMime;

    // Gentle quality pass first so brightness and crispness remain high
    if (preferredMime !== 'image/png') {
      while (bestBytes > profile.targetBytes && quality > profile.minQuality) {
        quality = Math.max(profile.minQuality, Number((quality - 0.06).toFixed(2)));
        const candidate = canvas.toDataURL(preferredMime, quality);
        const candidateBytes = estimateBase64Bytes(candidate);
        bestDataUrl = candidate;
        bestBytes = candidateBytes;
      }
    }

    // If still above target (e.g. very detailed photo or PNG fallback), scale gently down in steps
    let resizeAttempts = 0;
    while (bestBytes > HARD_MAX_BINARY_BYTES && resizeAttempts < 4) {
      resizeAttempts += 1;
      width = Math.max(200, Math.round(width * 0.82));
      height = Math.max(120, Math.round(height * 0.82));
      renderToCanvas(width, height);
      const q = preferredMime === 'image/png' ? 1 : Math.max(profile.minQuality, 0.72);
      bestDataUrl = canvas.toDataURL(preferredMime, q);
      bestBytes = estimateBase64Bytes(bestDataUrl);
    }

    // Final safety fallback to JPEG if lossless PNG logo still exceeds hard limit
    if (bestBytes > HARD_MAX_BINARY_BYTES && bestMime === 'image/png') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(loaded.source, 0, 0, width, height);
      bestMime = 'image/jpeg';
      bestDataUrl = canvas.toDataURL('image/jpeg', 0.82);
      bestBytes = estimateBase64Bytes(bestDataUrl);
    }

    if (bestBytes > HARD_MAX_BINARY_BYTES || bestDataUrl.length > 645_000) {
      throw new Error('Gambar masih terlalu besar setelah kompresi. Coba gunakan gambar dengan resolusi lebih kecil.');
    }

    const savingsPercent =
      file.size > 0
        ? Math.max(0, Math.round(((file.size - bestBytes) / file.size) * 100))
        : 0;

    return {
      dataUrl: bestDataUrl,
      mimeType: bestMime,
      width,
      height,
      originalBytes: file.size,
      compressedBytes: bestBytes,
      savingsPercent,
    };
  } finally {
    loaded.cleanup();
  }
}
