import { test, expect, FrameLocator, Page } from '@playwright/test';
import { annotateUat, getEnvCredentials, loginViaHeader } from '../src/utils/gati-helpers';

// Giu dung viewport khi record cac clip game de toa do canvas khop chuan
test.use({ viewport: { width: 2122, height: 1011 } });

interface CanvasGameConfig {
  slug: string;
  gameTitle: string;
  iframeHostPattern: RegExp;
  shopPathPattern: RegExp;
  // Click chon Server / Vao Game trong #layaCanvas
  enterGameClicks: Array<{ x: number; y: number; waitMs?: number }>;
  // Click tan thu / len cap (chi chay khi INGAME_ACCOUNT_MODE=new_account)
  tutorialClicks: Array<{ x: number; y: number; waitMs?: number }>;
  // Click mo trang Nap (tu man hinh chinh hoac nap dau) de mo tab shop.vnggames.com
  openTopupClicks: Array<{ x: number; y: number; waitMs?: number }>;
  // Click mo Avatar -> nut Sao chep UID trong game
  copyUidClicks: Array<{ x: number; y: number; waitMs?: number }>;
}

const GAME_CONFIGS: CanvasGameConfig[] = [
  {
    slug: 'tam-quoc-phan-cong',
    gameTitle: 'Tam Quốc Phản Công',
    iframeHostPattern: /3qpk-apisub\.choingay\.vn/i,
    shopPathPattern: /shop\.vnggames\.com\/vn\/game\/3qpk/i,
    enterGameClicks: [
      { x: 290, y: 685, waitMs: 1800 }, // Vao game / dong Loi ich offline (Biet roi)
      { x: 290, y: 685, waitMs: 1500 }, // Dong bang Chuc mung nhan (neu co)
    ],
    tutorialClicks: [
      { x: 287, y: 712, waitMs: 1500 },
      { x: 99, y: 462, waitMs: 1500 },
      { x: 291, y: 718, waitMs: 2500 },
      { x: 526, y: 18, waitMs: 1500 },
      { x: 518, y: 266, waitMs: 1500 },
    ],
    openTopupClicks: [
      { x: 518, y: 18, waitMs: 1800 }, // Icon + KNB / Nap
      { x: 433, y: 359, waitMs: 3000 }, // Chon goi nap 10.000 VND -> mo tab shop.vnggames.com
    ],
    copyUidClicks: [
      { x: 115, y: 840, waitMs: 1200 }, // Bam Tro lai (neu dang o bang Nap)
      { x: 35, y: 45, waitMs: 1500 },   // Mo Avatar goc tren trai (Chi tiet Chua Cong)
      { x: 245, y: 413, waitMs: 1000 }, // Click/double click khu vuc UID
    ],
  },
  {
    slug: 'kiem-vu-phong-van',
    gameTitle: 'Kiếm Vũ Phong Vân',
    iframeHostPattern: /kvpv-tjqy-center\.choingay\.vn/i,
    shopPathPattern: /shop\.vnggames\.com\/vn\/game\/kvpv/i,
    enterGameClicks: [
      { x: 1272, y: 178, waitMs: 2000 }, // Dong popup Mua Nhanh 1 TKP
    ],
    tutorialClicks: [
      { x: 1098, y: 791, waitMs: 2500 }, // Nhiem vu chinh tuyen
      { x: 1093, y: 735, waitMs: 2500 },
      { x: 1083, y: 779, waitMs: 3000 },
      { x: 1091, y: 641, waitMs: 2000 },
      { x: 1118, y: 786, waitMs: 4000 },
    ],
    openTopupClicks: [
      { x: 2045, y: 65, waitMs: 1800 },  // Nut Nap goc tren phai -> Qua Nap Lan Dau
      { x: 1060, y: 860, waitMs: 1800 }, // Nap 6 TKP -> Tiem Tien Phieu
      { x: 912, y: 393, waitMs: 3000 },  // Chon goi -> mo tab shop.vnggames.com
    ],
    copyUidClicks: [
      { x: 35, y: 45, waitMs: 1500 },    // Mo Avatar goc tren trai
      { x: 1190, y: 252, waitMs: 1000 }, // Nut Sao chep Nhan vat ID
    ],
  },
  {
    slug: 'than-ma-tu-tien',
    gameTitle: 'Thần Ma Tu Tiên',
    iframeHostPattern: /tqtm-tcdn\.choingay\.vn/i,
    shopPathPattern: /shop\.vnggames\.com\/vn\/game\/tmtt/i,
    enterGameClicks: [
      { x: 1060, y: 812, waitMs: 6000 }, // Bam nut Bat dau game
    ],
    tutorialClicks: [
      { x: 1180, y: 725, waitMs: 2000 },
      { x: 1096, y: 722, waitMs: 2500 },
      { x: 1087, y: 758, waitMs: 3000 },
      { x: 1080, y: 771, waitMs: 4000 },
      { x: 1110, y: 761, waitMs: 3000 },
    ],
    openTopupClicks: [
      { x: 180, y: 85, waitMs: 1800 },   // Nut Nap goc tren trai
      { x: 1122, y: 582, waitMs: 1500 }, // Qua Nap Dau / Tien Nap
      { x: 945, y: 296, waitMs: 3000 },  // Chon goi -> mo tab shop.vnggames.com
    ],
    copyUidClicks: [
      { x: 35, y: 105, waitMs: 1500 },   // Mo Avatar / Cai Dat Tro Choi
      { x: 1151, y: 693, waitMs: 1000 }, // Sao chep thong tin (chua UID)
    ],
  },
];

async function clickCanvasPoints(
  frame: FrameLocator,
  points: Array<{ x: number; y: number; waitMs?: number }>,
): Promise<void> {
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

test.describe('Ingame Play & Đối chiếu UID Trang Nạp (Canvas + Shop)', () => {
  for (const cfg of GAME_CONFIGS) {
    test(`Chơi game & đối chiếu UID nạp: ${cfg.gameTitle}`, async ({ page, context }, testInfo) => {
      const { username, password } = getEnvCredentials();
      const mode = process.env.INGAME_ACCOUNT_MODE || 'existing_account';

      annotateUat(testInfo, {
        module: 'Tương Tác Games & Nạp Ingame',
        action: `Vào game ${cfg.gameTitle} (${mode}), mở trang nạp shop.vnggames.com và đối chiếu UID nhân vật`,
        expected: 'Game load vào #layaCanvas bình thường, mở được tab nạp và UID trong game trùng khớp với ID nhân vật trên trang nạp',
      });

      await loginViaHeader(page, username, password);
      await page.goto(`/play/${cfg.slug}`);

      // Xac nhan thanh header choi game (Huong dan nap / Huong dan tan thu / Giftcode) hien thi
      await expect(page.locator('header').getByRole('link', { name: /Hướng dẫn nạp/i }).first()).toBeVisible({
        timeout: 20_000,
      });

      const gameIframeEl = page.locator('iframe').filter({ hasText: '' }).first();
      await expect(gameIframeEl).toBeVisible({ timeout: 30_000 });

      const gameFrame = page.frameLocator('iframe').first();
      const canvas = gameFrame.locator('#layaCanvas');
      await expect(canvas).toBeVisible({ timeout: 45_000 });

      // Doi man hinh splash/loading game chay xong
      await page.waitForTimeout(12000);
      await clickCanvasPoints(gameFrame, cfg.enterGameClicks);

      if (mode === 'new_account') {
        await clickCanvasPoints(gameFrame, cfg.tutorialClicks);
      }

      // Mo trang thanh toan shop.vnggames.com tu trong game
      // Luu y: waitForEvent('page') phai khong co predicate vi URL ban dau la about:blank
      const shopPromise = context.waitForEvent('page', { timeout: 25_000 });

      await clickCanvasPoints(gameFrame, cfg.openTopupClicks);
      const shopPage = await shopPromise;
      await shopPage.waitForURL(/shop\.vnggames\.com/i, { timeout: 20_000 });
      const shopCharacterId = await extractShopCharacterId(shopPage);

      // Quay lai tab game va bam nut Sao chep UID
      await page.bringToFront();
      await clickCanvasPoints(gameFrame, cfg.copyUidClicks);

      const clipboardText = await page.evaluate(async () => {
        try {
          return await navigator.clipboard.readText();
        } catch {
          return '';
        }
      });

      testInfo.annotations.push({
        type: 'uat_note',
        description: `Shop ID=${shopCharacterId} | Clipboard=${clipboardText}`,
      });

      // Xac minh UID tu clipboard co chua dung ID nhan vat tren trang nap
      expect(clipboardText, `Clipboard sau khi bam sao chep phai chua ID ${shopCharacterId}`).toContain(
        shopCharacterId,
      );

      await shopPage.close().catch(() => undefined);
    });
  }
});
