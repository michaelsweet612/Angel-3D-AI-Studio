import type { ImagePhotogrammetryMetrics } from '../types/model3d';
import { computeContourFromAlphaMask } from './geometryMath';

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Analyzes an uploaded image in the browser using an offscreen canvas to extract
 * true pixel dimensions, foreground contour profile, bilateral symmetry, and dominant colors.
 */
export async function analyzeImagePhotogrammetry(dataUrl: string): Promise<ImagePhotogrammetryMetrics> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const widthPx = img.naturalWidth || 512;
      const heightPx = img.naturalHeight || 512;
      const aspectRatio = Number((widthPx / Math.max(1, heightPx)).toFixed(3));

      const sampleW = 128;
      const sampleH = Math.max(32, Math.min(128, Math.round(sampleW / Math.max(0.25, aspectRatio))));

      const canvas = document.createElement('canvas');
      canvas.width = sampleW;
      canvas.height = sampleH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        reject(new Error('Canvas 2D context unavailable for image analysis.'));
        return;
      }

      ctx.drawImage(img, 0, 0, sampleW, sampleH);
      const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

      // Estimate background color from the 4 corners + border perimeter
      let bgR = 0;
      let bgG = 0;
      let bgB = 0;
      let borderCount = 0;
      let hasTransparency = false;

      for (let x = 0; x < sampleW; x++) {
        for (const y of [0, sampleH - 1]) {
          const i = (y * sampleW + x) * 4;
          if (data[i + 3] < 220) hasTransparency = true;
          bgR += data[i];
          bgG += data[i + 1];
          bgB += data[i + 2];
          borderCount++;
        }
      }
      bgR /= Math.max(1, borderCount);
      bgG /= Math.max(1, borderCount);
      bgB /= Math.max(1, borderCount);

      const mask = new Uint8Array(sampleW * sampleH);
      const colorBuckets = new Map<string, { r: number; g: number; b: number; count: number }>();

      for (let y = 0; y < sampleH; y++) {
        for (let x = 0; x < sampleW; x++) {
          const idx = (y * sampleW + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const a = data[idx + 3];

          let isFg = false;
          if (hasTransparency) {
            isFg = a > 40;
          } else {
            const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
            isFg = dist > 34;
          }

          if (isFg) {
            mask[y * sampleW + x] = 1;
            const qr = Math.round(r / 32) * 32;
            const qg = Math.round(g / 32) * 32;
            const qb = Math.round(b / 32) * 32;
            const key = `${qr},${qg},${qb}`;
            const bucket = colorBuckets.get(key);
            if (bucket) {
              bucket.r += r;
              bucket.g += g;
              bucket.b += b;
              bucket.count++;
            } else {
              colorBuckets.set(key, { r, g, b, count: 1 });
            }
          }
        }
      }

      const contour = computeContourFromAlphaMask(mask, sampleW, sampleH, 16);

      const dominantColors = Array.from(colorBuckets.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
        .map((c) => rgbToHex(c.r / c.count, c.g / c.count, c.b / c.count));

      resolve({
        widthPx,
        heightPx,
        aspectRatio,
        foregroundCoverage: contour.foregroundCoverage,
        boundingBoxNorm: contour.boundingBoxNorm,
        symmetryScoreX: contour.symmetryScoreX,
        dominantColors: dominantColors.length > 0 ? dominantColors : ['#475569', '#94a3b8'],
        contourProfile: contour.contourProfile,
        centroidNorm: contour.centroidNorm,
        estimatedVolumeRatio: contour.estimatedVolumeRatio,
      });
    };
    img.onerror = () => reject(new Error('Failed to decode uploaded image for photogrammetry analysis.'));
    img.src = dataUrl;
  });
}

/**
 * Downscales an uploaded image cleanly for API payload efficiency while preserving silhouette detail.
 */
export async function prepareImageForUpload(
  file: File
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const rawUrl = String(reader.result ?? '');
      const img = new Image();
      img.onload = () => {
        const maxEdge = 1024;
        const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight, 1));
        const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
        const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, 0.9);
        const base64 = dataUrl.split(',')[1] ?? '';
        resolve({ dataUrl, base64, mimeType });
      };
      img.onerror = () => reject(new Error('Unsupported or corrupted image format.'));
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}
