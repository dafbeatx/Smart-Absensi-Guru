/**
 * SMART ABSENSI GURU — INCIDENT PHOTO COMPRESSION & WATERMARK UTILITY
 * Mengompres foto bukti kendala presensi di sisi klien (<= 45 KB, WebP/JPEG, 480-540px)
 * disertai watermark identitas dan waktu WIB langsung pada piksel kanvas.
 */

export const INCIDENT_PHOTO_MAX_EDGE_PX = 520;
export const INCIDENT_PHOTO_TARGET_BYTES = 45 * 1024; // 45 KB = 46080 bytes

export interface CompressedIncidentPhotoResult {
  base64Data: string;
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  sizeBytes: number;
  width: number;
  height: number;
  watermarkText: string;
}

export function computeScaledDimensions(
  srcWidth: number,
  srcHeight: number,
  maxEdge: number = INCIDENT_PHOTO_MAX_EDGE_PX
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(srcWidth));
  const safeH = Math.max(1, Math.round(srcHeight));
  const safeMax = Math.max(120, Math.round(maxEdge));

  if (safeW <= safeMax && safeH <= safeMax) {
    return { width: safeW, height: safeH };
  }

  if (safeW >= safeH) {
    return {
      width: safeMax,
      height: Math.max(1, Math.round((safeH * safeMax) / safeW)),
    };
  }

  return {
    width: Math.max(1, Math.round((safeW * safeMax) / safeH)),
    height: safeMax,
  };
}

export function formatIncidentWatermarkText(
  teacherName: string,
  referenceDate: Date = new Date()
): string {
  const cleanName = String(teacherName || 'Guru')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);

  try {
    const dateStr = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(referenceDate);
    const timeStr = referenceDate
      .toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
      .replace('.', ':');
    return `${cleanName} · ${dateStr} ${timeStr} WIB`;
  } catch {
    const wib = new Date(referenceDate.getTime() + 7 * 3600 * 1000);
    return `${cleanName} · ${wib.toISOString().slice(0, 16).replace('T', ' ')} WIB`;
  }
}

export function estimateBase64DecodedBytes(base64Input: string): number {
  const cleaned = String(base64Input || '').replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!cleaned) return 0;
  const padding = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((cleaned.length * 3) / 4) - padding);
}

function drawWatermarkedCanvas(
  source: HTMLImageElement,
  targetW: number,
  targetH: number,
  watermarkText: string
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal menginisialisasi kanvas kompresi gambar.');
  }

  ctx.drawImage(source, 0, 0, targetW, targetH);

  // Subtle dark footer strip for high-contrast legible watermark
  const barHeight = Math.max(24, Math.round(targetH * 0.085));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fillRect(0, targetH - barHeight, targetW, barHeight);

  const fontSize = Math.max(10, Math.min(13, Math.round(barHeight * 0.52)));
  ctx.font = `600 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.fillText(watermarkText, 8, targetH - Math.floor(barHeight / 2), Math.max(40, targetW - 16));

  return canvas;
}

function exportCanvasAsDataUrl(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): { dataUrl: string; actualMime: 'image/webp' | 'image/jpeg' } {
  const webpOrJpeg = canvas.toDataURL(mimeType, quality);
  if (mimeType === 'image/webp' && !webpOrJpeg.startsWith('data:image/webp')) {
    const jpegUrl = canvas.toDataURL('image/jpeg', quality);
    return { dataUrl: jpegUrl, actualMime: 'image/jpeg' };
  }
  return { dataUrl: webpOrJpeg, actualMime: mimeType };
}

export async function compressIncidentPhoto(
  file: File,
  options: {
    teacherName: string;
    maxBytes?: number;
    maxEdgePx?: number;
    now?: Date;
  }
): Promise<CompressedIncidentPhotoResult> {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('Berkas bukti harus berupa gambar (JPG, PNG, atau WebP).');
  }

  const maxBytes = Math.min(INCIDENT_PHOTO_TARGET_BYTES, Math.max(10240, options.maxBytes ?? INCIDENT_PHOTO_TARGET_BYTES));
  const initialEdge = Math.min(540, Math.max(360, options.maxEdgePx ?? INCIDENT_PHOTO_MAX_EDGE_PX));
  const watermarkText = formatIncidentWatermarkText(options.teacherName, options.now);

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Gagal membaca berkas gambar untuk dikompresi.'));
    };
    img.src = objectUrl;
  });

  const edgeSteps = [initialEdge, 440, 360];
  const qualitySteps = [0.6, 0.55, 0.45, 0.36];
  let bestResult: CompressedIncidentPhotoResult | null = null;

  for (const edge of edgeSteps) {
    const dims = computeScaledDimensions(image.width || 520, image.height || 520, edge);
    const canvas = drawWatermarkedCanvas(image, dims.width, dims.height, watermarkText);

    for (const quality of qualitySteps) {
      const exported = exportCanvasAsDataUrl(canvas, 'image/webp', quality);
      const sizeBytes = estimateBase64DecodedBytes(exported.dataUrl);
      const base64Data = exported.dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

      bestResult = {
        base64Data,
        dataUrl: exported.dataUrl,
        mimeType: exported.actualMime,
        sizeBytes,
        width: dims.width,
        height: dims.height,
        watermarkText,
      };

      if (sizeBytes > 0 && sizeBytes <= maxBytes) {
        return bestResult;
      }
    }
  }

  if (bestResult && bestResult.sizeBytes <= maxBytes) {
    return bestResult;
  }

  throw new Error('Ukuran foto bukti terlalu padat untuk dikompresi di bawah 45 KB. Ambil ulang foto yang lebih ringan.');
}
