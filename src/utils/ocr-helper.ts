import { createWorker } from 'tesseract.js';
import { Page } from '@playwright/test';

export interface OcrUidResult {
  rawText: string;
  candidates: string[];
}

/**
 * Chup vung man hinh chua UID tren canvas va doc cac chuoi so >= 6 chu so bang Tesseract OCR.
 */
export async function readUidFromCanvasRegion(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
  saveScreenshotPath?: string,
): Promise<OcrUidResult> {
  const buffer = await page.screenshot({
    clip,
    path: saveScreenshotPath,
  });

  const worker = await createWorker('eng');
  try {
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
    });
    const { data } = await worker.recognize(buffer);
    const rawText = (data.text || '').trim();
    const candidates = rawText.match(/\d{6,}/g) || [];
    return { rawText, candidates };
  } finally {
    await worker.terminate();
  }
}
