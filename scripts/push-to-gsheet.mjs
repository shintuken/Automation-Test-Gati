import { chromium } from '@playwright/test';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const DEFAULT_SPREADSHEET_ID = '1z0aHzryH5my0YWuLc_guMWhTs7uVSv-TmtX50KVbrV4';
const MAX_DATA_URL_CHARS = 40_000;

function resolveScreenshotPath(rawPath, shotsDir) {
  if (!rawPath) return '';
  if (fs.existsSync(rawPath)) return rawPath;
  const fallback = path.join(shotsDir, path.basename(rawPath));
  return fs.existsSync(fallback) ? fallback : '';
}

/**
 * Nen anh PNG thanh JPEG thumbnail nho (< 40.000 ky tu base64) de nhung truc tiep vao o Google Sheets
 */
async function buildCompressedThumbnails(rows, shotsDir) {
  const targets = rows
    .map((r, idx) => ({
      idx,
      filePath: resolveScreenshotPath(r.screenshotPath, shotsDir),
    }))
    .filter((t) => Boolean(t.filePath));

  if (targets.length === 0) {
    return { dataUrls: new Map(), totalKb: 0 };
  }

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const dataUrls = new Map();
  let totalChars = 0;

  try {
    const page = await browser.newPage();

    for (const item of targets) {
      const pngB64 = fs.readFileSync(item.filePath).toString('base64');
      const dataUrl = await page
        .evaluate(
          async ({ b64, maxChars }) => {
            const img = new Image();
            img.src = `data:image/png;base64,${b64}`;
            await new Promise((resolve, reject) => {
              img.onload = () => resolve();
              img.onerror = () => reject(new Error('Image load failed'));
            });

            const renderJpeg = (targetW, quality) => {
              const w = Math.min(targetW, img.width || targetW);
              const h = Math.max(1, Math.round(((img.height || 180) * w) / (img.width || 320)));
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              if (!ctx) return '';
              ctx.fillStyle = '#0f172a';
              ctx.fillRect(0, 0, w, h);
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(img, 0, 0, w, h);
              return canvas.toDataURL('image/jpeg', quality);
            };

            const presets = [
              [340, 0.78],
              [300, 0.68],
              [260, 0.6],
              [220, 0.52],
            ];
            for (const [w, q] of presets) {
              const out = renderJpeg(w, q);
              if (out && out.length <= maxChars) return out;
            }
            return renderJpeg(180, 0.45);
          },
          { b64: pngB64, maxChars: MAX_DATA_URL_CHARS },
        )
        .catch(() => '');

      if (dataUrl && dataUrl.length <= MAX_DATA_URL_CHARS) {
        dataUrls.set(item.idx, dataUrl);
        totalChars += dataUrl.length;
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
  }

  return { dataUrls, totalKb: Math.round((totalChars * 0.75) / 1024) };
}

async function main() {
  const spreadsheetId = process.env.GSHEET_SPREADSHEET_ID || DEFAULT_SPREADSHEET_ID;
  const sheetUrl =
    process.env.GSHEET_URL || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  const webhookUrl = process.env.GSHEET_WEBHOOK_URL;
  if (!webhookUrl) {
    console.error(`Thieu GSHEET_WEBHOOK_URL trong file .env.`);
    console.error(`Hay mo Google Sheet: ${sheetUrl}`);
    console.error(
      `-> Extensions -> Apps Script -> dan file google-apps-script/Code.gs -> Deploy Web app -> dan URL vao GSHEET_WEBHOOK_URL trong .env`,
    );
    process.exit(1);
  }

  const reportsRoot = path.resolve(process.cwd(), 'reports');
  if (!fs.existsSync(reportsRoot)) {
    console.error('Chua co thu muc reports/. Hay chay test truoc.');
    process.exit(1);
  }

  const dateDirs = fs.readdirSync(reportsRoot).sort().reverse();
  if (dateDirs.length === 0) {
    console.error('Khong tim thay report nao trong reports/.');
    process.exit(1);
  }

  const latestDate = dateDirs[0];
  const reportDir = path.join(reportsRoot, latestDate);
  const shotsDir = path.join(reportDir, 'screenshots');
  const jsonFile = path.join(reportDir, `uat-report-${latestDate}.json`);
  if (!fs.existsSync(jsonFile)) {
    console.error(`Khong tim thay file ${jsonFile}`);
    process.exit(1);
  }

  const rawPayload = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
  const rows = Array.isArray(rawPayload.rows) ? rawPayload.rows : [];

  console.log(`Dang nen anh bang chung cho ngay ${latestDate} (${rows.length} test cases)...`);
  const { dataUrls, totalKb } = await buildCompressedThumbnails(rows, shotsDir);
  console.log(`Da chuan bi ${dataUrls.size}/${rows.length} anh thumbnail (~${totalKb} KB).`);

  const payload = {
    ...rawPayload,
    spreadsheetId,
    rows: rows.map((r, idx) => ({
      ...r,
      screenshotFileName: r.screenshotPath ? path.basename(r.screenshotPath) : '',
      screenshotDataUrl: dataUrls.get(idx) || '',
    })),
  };

  if (process.argv.includes('--dry-run')) {
    const maxLen = Math.max(0, ...payload.rows.map((r) => r.screenshotDataUrl.length));
    console.log(`[Dry Run] Payload san sang (${Buffer.byteLength(JSON.stringify(payload)) / 1024 | 0} KB, max DataURL=${maxLen} chars). Khong gui POST.`);
    return;
  }

  console.log(`Dang day report len Google Sheets: ${sheetUrl}`);
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  console.log('Phan hoi tu Google Sheets:', res.status, text);

  try {
    const parsed = JSON.parse(text);
    if (!parsed.ok) {
      process.exitCode = 1;
    }
  } catch {
    if (!res.ok) process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
