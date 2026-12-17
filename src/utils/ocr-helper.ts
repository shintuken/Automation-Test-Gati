import { createWorker, PSM } from 'tesseract.js';
import type { Page } from '@playwright/test';
import fs from 'fs';

export interface OcrUidResult {
  rawText: string;
  candidates: string[];
}

export interface OcrMatchResult {
  matched: boolean;
  mode: 'exact' | 'fuzzy-ocr' | 'none';
  matchedValue?: string;
  detail?: string;
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function digitsLooseEqual(a: string, b: string): boolean {
  if (a === b) return true;
  return (a === '7' && b === '1') || (a === '1' && b === '7');
}

function sameEdgePattern(shopEdge: string, candEdge: string): boolean {
  if (shopEdge.length !== candEdge.length) return false;
  for (let i = 0; i < shopEdge.length; i++) {
    if (!digitsLooseEqual(shopEdge[i], candEdge[i])) return false;
  }
  return true;
}

/**
 * So khop UID tu Shop voi ket qua OCR:
 * 1) Uu tien khop chinh xac 100% (exact).
 * 2) Neu UID dai (>= 10 so) va font game qua nho khien Tesseract nham/nuot vai ky tu (VD: 7 <-> 1),
 *    cho phep khop fuzzy-ocr khi:
 *    - 4 so dau & 2 so cuoi khop (cho phep rieng cap nham kinh dien 7 <-> 1 cua font manh, van chan sai so khac)
 *    - Do dai chenh khong qua 2 ky tu
 *    - Khoang cach Levenshtein <= 25% do dai UID (tuong dong >= 75%)
 */
export function isOcrUidMatch(shopId: string, candidates: string[], rawText: string): OcrMatchResult {
  const cleanShop = shopId.trim();
  const compactRaw = rawText.replace(/\s+/g, '');

  if (
    candidates.some((c) => c === cleanShop || c.includes(cleanShop)) ||
    compactRaw.includes(cleanShop)
  ) {
    return { matched: true, mode: 'exact', matchedValue: cleanShop };
  }

  if (cleanShop.length >= 10) {
    const prefix = cleanShop.slice(0, 4);
    const suffix = cleanShop.slice(-2);
    const maxDist = Math.floor(cleanShop.length * 0.25);

    let bestCand = '';
    let bestDist = Infinity;

    for (const cand of candidates) {
      if (Math.abs(cand.length - cleanShop.length) > 2) continue;
      if (
        !sameEdgePattern(prefix, cand.slice(0, 4)) ||
        !sameEdgePattern(suffix, cand.slice(-2))
      ) {
        continue;
      }

      const dist = levenshteinDistance(cleanShop, cand);
      if (dist <= maxDist && dist < bestDist) {
        bestDist = dist;
        bestCand = cand;
      }
    }

    if (bestCand) {
      const similarityPct = Math.round(((cleanShop.length - bestDist) / cleanShop.length) * 100);
      return {
        matched: true,
        mode: 'fuzzy-ocr',
        matchedValue: bestCand,
        detail: `tuong dong ${similarityPct}% (lech ${bestDist}/${cleanShop.length} ky tu do font nho)`,
      };
    }
  }

  return { matched: false, mode: 'none' };
}

/**
 * Phong to anh 3x + tang tuong phan bang <canvas> trong trinh duyet (phu hop chu toi tren nen sang).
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
 * Chuyen anh chu TRANG tren nen TOI (VD: Than Ma Tu Tien) sang chu DEN tren nen TRANG tinh + phong to 4x.
 */
async function enhanceLightTextOnDarkBg(
  page: Page,
  pngBuffer: Buffer,
  scale = 4,
  threshold = 190,
): Promise<Buffer> {
  const base64 = pngBuffer.toString('base64');
  const enhancedBase64 = await page
    .evaluate(
      async ({ b64, factor, thresh }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Image load failed'));
        });

        const pad = 24;
        const w = Math.max(1, Math.round(img.width * factor));
        const h = Math.max(1, Math.round(img.height * factor));
        const canvas = document.createElement('canvas');
        canvas.width = w + pad * 2;
        canvas.height = h + pad * 2;
        const ctx = canvas.getContext('2d');
        if (!ctx) return b64;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, pad, pad, w, h);

        const imgData = ctx.getImageData(pad, pad, w, h);
        const p = imgData.data;
        for (let i = 0; i < p.length; i += 4) {
          const lum = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
          const v = lum > thresh ? 0 : 255;
          p[i] = v;
          p[i + 1] = v;
          p[i + 2] = v;
          p[i + 3] = 255;
        }
        ctx.putImageData(imgData, pad, pad);

        return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
      },
      { b64: base64, factor: scale, thresh: threshold },
    )
    .catch(() => base64);

  return Buffer.from(enhancedBase64, 'base64');
}

/**
 * Chup vung man hinh chua UID tren canvas, phong to & loc tuong phan ca 2 che do (nen sang + nen toi)
 * roi doc cac chuoi so >= 6 chu so bang Tesseract OCR.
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

  const isSmallCrop = Boolean(clip && clip.width <= 1200 && clip.height <= 320);

  const enhancedBuffer = await enhanceImageForOcr(page, rawBuffer, isSmallCrop ? 3 : 1);
  if (saveScreenshotPath) {
    const enhPath = saveScreenshotPath.replace(/\.png$/i, '-ocr3x.png');
    fs.writeFileSync(enhPath, enhancedBuffer);
  }

  const worker = await createWorker('eng');
  try {
    const texts: string[] = [];

    // Pass 1: Nen sang / chu toi (PSM mac dinh)
    const pass1 = await worker.recognize(enhancedBuffer);
    texts.push((pass1.data.text || '').trim());

    // Pass 2: Nen sang / chu toi (chi lay chu so, SPARSE_TEXT)
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
    });
    const pass2 = await worker.recognize(enhancedBuffer);
    texts.push((pass2.data.text || '').trim());

    // Pass 3 & 4: Chi chay tren vung crop nho (1 dong UID) — KHONG chay PSM.SINGLE_LINE 4x tren anh toan man hinh
    if (isSmallCrop) {
      for (const thresh of [180, 190, 200]) {
        const darkBgBuf = await enhanceLightTextOnDarkBg(page, rawBuffer, 4, thresh);
        if (saveScreenshotPath && thresh === 190) {
          const invPath = saveScreenshotPath.replace(/\.png$/i, '-ocr-inv4x.png');
          fs.writeFileSync(invPath, darkBgBuf);
        }

        await worker.setParameters({
          tessedit_char_whitelist: '',
          tessedit_pageseg_mode: PSM.SINGLE_LINE,
        });
        const pLine = await worker.recognize(darkBgBuf);
        texts.push((pLine.data.text || '').trim());

        await worker.setParameters({
          tessedit_char_whitelist: '0123456789',
          tessedit_pageseg_mode: PSM.SINGLE_LINE,
        });
        const pDigits = await worker.recognize(darkBgBuf);
        texts.push((pDigits.data.text || '').trim());
      }
    }

    const combinedRaw = texts.filter(Boolean).join(' | ');
    const found = new Set<string>();
    for (const t of texts) {
      for (const m of t.match(/\d{6,}/g) || []) found.add(m);
      for (const m of t.replace(/[^\d]/g, ' ').match(/\d{6,}/g) || []) found.add(m);
    }

    return {
      rawText: combinedRaw,
      candidates: Array.from(found),
    };
  } finally {
    await worker.terminate();
  }
}
