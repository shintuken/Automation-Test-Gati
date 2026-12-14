import { createWorker, PSM } from 'tesseract.js';
import { Page } from '@playwright/test';
import fs from 'fs';

export interface OcrUidResult {
  rawText: string;
  candidates: string[];
}

/**
 * Phong to anh 3x + tang tuong phan bang <canvas> trong trinh duyet de Tesseract doc so nho tren game canvas chuan hon.
 */
async function enhanceImageForOcr(page: Page, pngBuffer: Buffer, scale = 3): Promise<Buffer> {
  const base64 = pngBuffer.toString('base64');
  const enhancedBase64 = await page
    .evaluate(
      async ({ b64, factor }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Image load failed'));
        });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * factor));
        canvas.height = Math.max(1, Math.round(img.height * factor));
        const ctx = canvas.getContext('2d');
        if (!ctx) return b64;

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.filter = 'grayscale(100%) contrast(175%)';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
      },
      { b64: base64, factor: scale },
    )
    .catch(() => base64);

  return Buffer.from(enhancedBase64, 'base64');
}

/**
 * Chup vung man hinh chua UID tren canvas, phong to 3x va doc cac chuoi so >= 6 chu so bang Tesseract OCR.
 */
export async function readUidFromCanvasRegion(
  page: Page,
  clip?: { x: number; y: number; width: number; height: number },
  saveScreenshotPath?: string,
): Promise<OcrUidResult> {
  const rawBuffer = await page.screenshot({
    ...(clip ? { clip } : {}),
    path: saveScreenshotPath,
  });

  const enhancedBuffer = await enhanceImageForOcr(page, rawBuffer, clip ? 3 : 2);
  if (saveScreenshotPath) {
    const enhPath = saveScreenshotPath.replace(/\.png$/i, '-ocr3x.png');
    fs.writeFileSync(enhPath, enhancedBuffer);
  }

  const worker = await createWorker('eng');
  try {
    // Pass 1: Khong gioi han ky tu (tranh ep chu thanh so nham), PSM mac dinh
    const pass1 = await worker.recognize(enhancedBuffer);
    const text1 = (pass1.data.text || '').trim();

    // Pass 2: Chi lay chu so voi SPARSE_TEXT (tot cho UI game nhieu khung)
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
    });
    const pass2 = await worker.recognize(enhancedBuffer);
    const text2 = (pass2.data.text || '').trim();

    const combinedRaw = [text1, text2].filter(Boolean).join(' | ');
    const found = new Set<string>([
      ...(text1.match(/\d{6,}/g) || []),
      ...(text2.match(/\d{6,}/g) || []),
      ...(text1.replace(/[^\d]/g, ' ').match(/\d{6,}/g) || []),
    ]);

    return {
      rawText: combinedRaw,
      candidates: Array.from(found),
    };
  } finally {
    await worker.terminate();
  }
}
