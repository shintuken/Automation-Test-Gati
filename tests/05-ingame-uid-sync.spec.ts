import { test, expect, FrameLocator, Page } from '@playwright/test';
import path from 'path';
import {
  annotateUat,
  getIngameCredentialsAndMode,
  loginViaHeader,
} from '../src/utils/gati-helpers';
import { readUidFromCanvasRegion } from '../src/utils/ocr-helper';

// Giu dung viewport khi record cac clip game de toa do canvas khop chuan
test.use({ viewport: { width: 2122, height: 1011 } });

interface CanvasPoint {
  x: number;
  y: number;
  waitMs?: number;
}

interface CanvasGameConfig {
  slug: string;
  gameTitle: string;
  shopPathPattern: RegExp;
  enterGameClicks: CanvasPoint[];
  tutorialClicks: CanvasPoint[];
  openTopupClicks: CanvasPoint[];
  uidProfileClicks: CanvasPoint[];
  // Toa do vung chua so UID tinh tu goc tren-trai cua #layaCanvas
  uidOcrClipOffset: { x: number; y: number; width: number; height: number };
}

const GAME_CONFIGS: CanvasGameConfig[] = [
  {
    slug: 'tam-quoc-phan-cong',
    gameTitle: 'Tam Quốc Phản Công',
    shopPathPattern: /shop\.vnggames\.com\/vn\/game\/3qpk/i,
    enterGameClicks: [
      { x: 287, y: 712, waitMs: 3000 }, // Vao Game
      { x: 290, y: 685, waitMs: 1500 }, // Dong Loi ich offline (neu co)
      { x: 290, y: 685, waitMs: 1200 }, // Dong Chuc mung nhan (neu co)
    ],
    tutorialClicks: [
      // Chuoi click tan thu 40-50s qua Ai 1-5 de mo nut + KNB
      { x: 290, y: 705, waitMs: 2500 },
      { x: 290, y: 705, waitMs: 2500 },
      { x: 99, y: 462, waitMs: 2000 },
      { x: 291, y: 718, waitMs: 3000 },
      { x: 291, y: 718, waitMs: 3000 },
      { x: 290, y: 685, waitMs: 3000 },
      { x: 291, y: 718, waitMs: 3500 },
      { x: 291, y: 718, waitMs: 3500 },
      { x: 290, y: 685, waitMs: 3500 },
      { x: 291, y: 718, waitMs: 4000 },
      { x: 290, y: 685, waitMs: 3500 },
      { x: 526, y: 18, waitMs: 1500 },
      { x: 518, y: 266, waitMs: 1500 },
    ],
    openTopupClicks: [
      { x: 518, y: 18, waitMs: 1800 }, // Icon + KNB
      { x: 433, y: 359, waitMs: 3000 }, // Goi nap 20.000 / 10.000 VND -> shop.vnggames.com
    ],
    uidProfileClicks: [
      { x: 80, y: 840, waitMs: 1200 }, // Tro lai tu bang Nap (neu dang mo)
      { x: 290, y: 520, waitMs: 800 }, // Don popup huong dan can tro (neu co)
      { x: 35, y: 45, waitMs: 1500 }, // Mo Avatar -> Chi Tiet Chua Cong
    ],
    uidOcrClipOffset: { x: 138, y: 392, width: 185, height: 42 },
  },
  {
    slug: 'kiem-vu-phong-van',
    gameTitle: 'Kiếm Vũ Phong Vân',
    shopPathPattern: /shop\.vnggames\.com\/vn\/game\/kvpv/i,
    enterGameClicks: [
      { x: 1272, y: 178, waitMs: 2000 }, // Dong popup Mua Nhanh 1 TKP
    ],
    tutorialClicks: [
      // Nhiem vu chinh tuyen & don popup Thang Loi / Nhan ngoai hinh
      { x: 1098, y: 791, waitMs: 3500 },
      { x: 1093, y: 735, waitMs: 3500 },
      { x: 1083, y: 779, waitMs: 4000 },
      { x: 1060, y: 795, waitMs: 2000 }, // Dong y thang loi (neu co)
      { x: 1091, y: 641, waitMs: 3000 },
      { x: 1118, y: 786, waitMs: 4500 },
      { x: 1060, y: 795, waitMs: 2000 },
    ],
    openTopupClicks: [
      { x: 2045, y: 65, waitMs: 1800 }, // Nut Nap goc tren phai -> Qua Nap Lan Dau
      { x: 1060, y: 860, waitMs: 1800 }, // Nap 6 TKP
      { x: 1135, y: 610, waitMs: 1800 }, // Bam Dong y tren popup "Tien Phieu khong du"
      { x: 912, y: 393, waitMs: 3000 }, // Chon goi 20.000 VND -> shop.vnggames.com
    ],
    uidProfileClicks: [
      { x: 35, y: 45, waitMs: 1500 }, // Mo Avatar -> Thong tin nhan vat
      { x: 1190, y: 252, waitMs: 1000 }, // Bam Sao chep (bo tro them clipboard)
    ],
    uidOcrClipOffset: { x: 960, y: 265, width: 220, height: 52 },
  },
  {
    slug: 'than-ma-tu-tien',
    gameTitle: 'Thần Ma Tu Tiên',
    shopPathPattern: /shop\.vnggames\.com\/vn\/game\/tmtt/i,
    enterGameClicks: [
      { x: 1060, y: 812, waitMs: 6000 }, // Bam Bat dau game
      { x: 1274, y: 188, waitMs: 1500 }, // Dong popup Dac Quyen Server Nho (neu co)
      { x: 1060, y: 725, waitMs: 1500 }, // Dong popup VIP / chao mung (neu co)
    ],
    tutorialClicks: [
      // Tang cap tan thu nhanh (~20-25s)
      { x: 1080, y: 771, waitMs: 4000 },
      { x: 1080, y: 771, waitMs: 4000 },
      { x: 1080, y: 771, waitMs: 4000 },
      { x: 1080, y: 771, waitMs: 4000 },
      { x: 1110, y: 761, waitMs: 3500 },
    ],
    openTopupClicks: [
      { x: 180, y: 85, waitMs: 1800 }, // Nut Nap goc tren trai (hoac Toc Thang Cap)
      { x: 1122, y: 582, waitMs: 1800 }, // Qua Nap Dau / Mua Bang
      { x: 1135, y: 610, waitMs: 1800 }, // Bam Dong y tren popup "Tien Phieu khong du"
      { x: 945, y: 296, waitMs: 3000 }, // Chon goi 20.000 VND -> shop.vnggames.com
    ],
    uidProfileClicks: [
      { x: 35, y: 105, waitMs: 1500 }, // Mo Avatar -> Cai Dat Tro Choi
      { x: 1151, y: 693, waitMs: 1000 }, // Bam Sao chep thong tin
    ],
    uidOcrClipOffset: { x: 970, y: 670, width: 180, height: 48 },
  },
];

async function clickCanvasPoints(frame: FrameLocator, points: CanvasPoint[]): Promise<void> {
  const canvas = frame.locator('#layaCanvas');
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  for (const pt of points) {
    await canvas.click({ position: { x: pt.x, y: pt.y } });
    await new Promise((r) => setTimeout(r, pt.waitMs ?? 1200));
  }
}

async function extractShopCharacterId(shopPage: Page): Promise<string> {
  await shopPage.waitForLoadState('domcontentloaded');
  await expect(shopPage.getByText('1. Thông tin nhân vật').first()).toBeVisible({ timeout: 20_000 });

  let foundId = '';
  await expect
    .poll(
      async () => {
        const bodyText = await shopPage.locator('body').innerText().catch(() => '');
        const match =
          bodyText.match(/ID nhân vật\s*[:\s\r\n]+\s*(\d{6,})/i) || bodyText.match(/(\d{8,})/);
        foundId = match ? match[1] : '';
        return foundId;
      },
      { timeout: 15_000, message: 'Khong doc duoc ID nhan vat tren trang shop.vnggames.com' },
    )
    .toMatch(/^\d{6,}$/);

  return foundId;
}

test.describe('Ingame Play & Đối chiếu UID Trang Nạp (Canvas + OCR + Shop)', () => {
  for (const cfg of GAME_CONFIGS) {
    test(`Chơi game & đối chiếu UID nạp: ${cfg.gameTitle}`, async ({ page, context }, testInfo) => {
      const { username, password, mode, source } = getIngameCredentialsAndMode();

      annotateUat(testInfo, {
        module: 'Tương Tác Games & Nạp Ingame',
        action: `Vào game ${cfg.gameTitle} (${username} - ${mode}), mở trang nạp shop.vnggames.com và đối chiếu UID bằng OCR/Clipboard`,
        expected: 'Game load vào #layaCanvas bình thường, mở được tab nạp và UID trong game trùng khớp với ID nhân vật trên trang nạp',
      });

      await loginViaHeader(page, username, password);
      await page.goto(`/play/${cfg.slug}`);

      // Xac nhan thanh header choi game (Huong dan nap / Huong dan tan thu / Giftcode) hien thi
      await expect(page.locator('header').getByRole('link', { name: /Hướng dẫn nạp/i }).first()).toBeVisible({
        timeout: 20_000,
      });

      const gameIframeEl = page.locator('iframe').first();
      await expect(gameIframeEl).toBeVisible({ timeout: 30_000 });

      const gameFrame = page.frameLocator('iframe').first();
      const canvas = gameFrame.locator('#layaCanvas');
      await expect(canvas).toBeVisible({ timeout: 45_000 });

      // Doi man hinh splash/loading game chay xong
      await page.waitForTimeout(12_000);
      await clickCanvasPoints(gameFrame, cfg.enterGameClicks);

      if (mode === 'new_account') {
        await clickCanvasPoints(gameFrame, cfg.tutorialClicks);
      }

      // Mo trang thanh toan shop.vnggames.com tu trong game
      const shopPromise = context.waitForEvent('page', { timeout: 25_000 });
      await clickCanvasPoints(gameFrame, cfg.openTopupClicks);
      const shopPage = await shopPromise;
      await shopPage.waitForURL(/shop\.vnggames\.com/i, { timeout: 20_000 });
      const shopCharacterId = await extractShopCharacterId(shopPage);

      // Quay lai tab game, mo bang thong tin nhan vat va doc UID bang OCR + Clipboard
      await page.bringToFront();
      await clickCanvasPoints(gameFrame, cfg.uidProfileClicks);

      const canvasBox = await canvas.boundingBox();
      if (!canvasBox) {
        throw new Error('Khong lay duoc kich thuoc #layaCanvas de chup anh OCR');
      }

      const fullShotPath = testInfo.outputPath(`uid-profile-${cfg.slug}.png`);
      await page.screenshot({ path: fullShotPath });
      await testInfo.attach(`profile-${cfg.slug}`, { path: fullShotPath, contentType: 'image/png' });

      const ocrClip = {
        x: Math.max(0, Math.round(canvasBox.x + cfg.uidOcrClipOffset.x)),
        y: Math.max(0, Math.round(canvasBox.y + cfg.uidOcrClipOffset.y)),
        width: cfg.uidOcrClipOffset.width,
        height: cfg.uidOcrClipOffset.height,
      };
      const ocrCropPath = testInfo.outputPath(`uid-ocr-${cfg.slug}.png`);
      const ocrResult = await readUidFromCanvasRegion(page, ocrClip, ocrCropPath);

      const clipboardText = await page.evaluate(async () => {
        try {
          return await navigator.clipboard.readText();
        } catch {
          return '';
        }
      });

      const matchedByOcr =
        ocrResult.candidates.some((c) => c === shopCharacterId || c.includes(shopCharacterId)) ||
        ocrResult.rawText.replace(/\s+/g, '').includes(shopCharacterId);
      const matchedByClipboard = clipboardText.includes(shopCharacterId);

      testInfo.annotations.push({
        type: 'uat_note',
        description: `Acc=${username} (${source}) | Shop ID=${shopCharacterId} | OCR=[${ocrResult.candidates.join(',')}] | Clipboard=${clipboardText}`,
      });

      expect(
        matchedByOcr || matchedByClipboard,
        `UID khong khop! Shop ID=${shopCharacterId}, OCR="${ocrResult.rawText}", Clipboard="${clipboardText}"`,
      ).toBe(true);

      await shopPage.close().catch(() => undefined);
    });
  }
});
