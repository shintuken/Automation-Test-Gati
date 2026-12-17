import { test, expect, BrowserContext, Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import {
  annotateUat,
  getActiveTestCredentials,
  loginViaHeader,
} from '../src/utils/gati-helpers';
import { isOcrUidMatch, readUidFromCanvasRegion } from '../src/utils/ocr-helper';

const READY_FILE = path.resolve(process.cwd(), '.ingame-ready.txt');

// Mo cua so Edge full man hinh (maximized) de game hien thi day du, khong bi cat mat phan duoi
test.use({
  viewport: null,
  launchOptions: {
    args: ['--start-maximized'],
  },
});

interface RelativeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface IngameConfig {
  slug: string;
  gameTitle: string;
  shopPathPattern: RegExp;
  uidHint: string;
  // Ty le (0..1) cua vung hien thi UID tinh theo #layaCanvas (khong phu thuoc do phan giai man hinh)
  uidBoxRatio: RelativeBox;
}

const GAME_CONFIGS: IngameConfig[] = [
  {
    slug: 'tam-quoc-phan-cong',
    gameTitle: 'Tam Quốc Phản Công',
    shopPathPattern: /shop\.vnggames\.com\/vn\/game\/3qpk/i,
    uidHint: 'Bấm Avatar góc trên trái -> mở bảng "Chi Tiết Chúa Công" (hiển thị dòng UID: ...)',
    uidBoxRatio: { x: 0.12, y: 0.36, width: 0.65, height: 0.16 },
  },
  {
    slug: 'kiem-vu-phong-van',
    gameTitle: 'Kiếm Vũ Phong Vân',
    shopPathPattern: /shop\.vnggames\.com\/vn\/game\/kvpv/i,
    uidHint: 'Bấm Avatar góc trên trái -> mở "Thông tin nhân vật" (hiển thị Nhân vật ID, có thể bấm Sao chép)',
    uidBoxRatio: { x: 0.32, y: 0.2, width: 0.36, height: 0.18 },
  },
  {
    slug: 'than-ma-tu-tien',
    gameTitle: 'Thần Ma Tu Tiên',
    shopPathPattern: /shop\.vnggames\.com\/vn\/game\/tmtt/i,
    uidHint: 'Bấm Avatar góc trên trái -> mở "Cài Đặt Trò Chơi" (có thể bấm "Sao chép thông tin" để đối chiếu 100% qua Clipboard)',
    uidBoxRatio: { x: 0.32, y: 0.69, width: 0.36, height: 0.08 },
  },
];

function consumeReadySignal(): string | null {
  if (!fs.existsSync(READY_FILE)) return null;
  try {
    const raw = fs.readFileSync(READY_FILE, 'utf8').trim();
    fs.unlinkSync(READY_FILE);
    return raw.split(':')[0] || 'READY';
  } catch {
    return null;
  }
}

async function injectFloatingCompareButton(page: Page, gameTitle: string): Promise<void> {
  await page
    .evaluate((title) => {
      (window as unknown as Record<string, unknown>).__GATI_UID_READY = false;
      const existing = document.getElementById('gati-qa-compare-btn');
      if (existing) existing.remove();

      const btn = document.createElement('button');
      btn.id = 'gati-qa-compare-btn';
      btn.type = 'button';
      btn.textContent = `✅ [${title}] Đã mở đủ 2 màn hình — BẤM ĐỂ SO SÁNH UID`;
      Object.assign(btn.style, {
        position: 'fixed',
        top: '6px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: '2147483647',
        background: '#16a34a',
        color: '#ffffff',
        border: '2px solid #ffffff',
        borderRadius: '8px',
        padding: '8px 18px',
        fontSize: '14px',
        fontWeight: '700',
        cursor: 'pointer',
        boxShadow: '0 4px 14px rgba(0,0,0,0.45)',
      });
      btn.addEventListener('click', () => {
        (window as unknown as Record<string, unknown>).__GATI_UID_READY = true;
        btn.textContent = '⏳ Đang chụp ảnh & so sánh 2 UID...';
        btn.style.background = '#2563eb';
      });
      document.body.appendChild(btn);
    }, gameTitle)
    .catch(() => undefined);
}

async function removeFloatingCompareButton(page: Page): Promise<void> {
  await page
    .evaluate(() => {
      const el = document.getElementById('gati-qa-compare-btn');
      if (el) el.remove();
      (window as unknown as Record<string, unknown>).__GATI_UID_READY = false;
    })
    .catch(() => undefined);
}

async function waitForUserReady(page: Page, gameTitle: string, uidHint: string): Promise<string> {
  // Xoa tin hieu cu (neu con sot)
  consumeReadySignal();
  await injectFloatingCompareButton(page, gameTitle);

  console.log(`\n[${gameTitle}] Da mo game xong! Hay thao tac tren cua so Edge:`);
  console.log(`  1) Vao game & mo trang nap (giu tab shop.vnggames.com mo san)`);
  console.log(`  2) ${uidHint}`);
  console.log(
    `>>> Xong ca 2 man hinh: BAM NUT MAU XANH o giua thanh tren cung Edge HOAC bam [Enter] tai terminal nay (go "fail" + Enter neu muon danh dau FAIL)...`,
  );

  const deadline = Date.now() + 840_000;
  while (Date.now() < deadline) {
    const fileSignal = consumeReadySignal();
    if (fileSignal) {
      await removeFloatingCompareButton(page);
      return fileSignal;
    }

    const clickedInBrowser = await page
      .evaluate(() => Boolean((window as unknown as Record<string, unknown>).__GATI_UID_READY))
      .catch(() => false);
    if (clickedInBrowser) {
      await removeFloatingCompareButton(page);
      return 'BROWSER_BTN';
    }

    await new Promise((r) => setTimeout(r, 300));
  }

  await removeFloatingCompareButton(page);
  throw new Error(`[${gameTitle}] Qua thoi gian cho thao tac (14 phut).`);
}

function readWindowsClipboard(): string {
  try {
    return execSync('powershell -NoProfile -Command "Get-Clipboard"', {
      encoding: 'utf8',
      timeout: 3_000,
    }).trim();
  } catch {
    return '';
  }
}

function findShopPage(context: BrowserContext, pattern: RegExp): Page | undefined {
  const pages = context.pages().filter((p) => !p.isClosed());
  return (
    pages.find((p) => pattern.test(p.url())) ||
    pages.find((p) => /shop\.vnggames\.com/i.test(p.url()))
  );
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

test.describe('Ingame Play & Đối chiếu UID Trang Nạp (Human-in-the-loop)', () => {
  // Cho phep toi da 15 phut moi game de ban thoai mai thao tac trong game
  test.setTimeout(900_000);

  const gameFilter = (process.env.GATI_GAME_FILTER || '').trim().toLowerCase();
  const activeConfigs = gameFilter
    ? GAME_CONFIGS.filter((c) => c.slug.includes(gameFilter) || c.gameTitle.toLowerCase().includes(gameFilter))
    : GAME_CONFIGS;

  for (const cfg of activeConfigs) {
    test(`Chơi game & đối chiếu UID nạp: ${cfg.gameTitle}`, async ({ page, context }, testInfo) => {
      const { username, password, source } = getActiveTestCredentials();

      annotateUat(testInfo, {
        module: 'Tương Tác Games & Nạp Ingame',
        action: `Mở game ${cfg.gameTitle} (${username}), người test mở sẵn trang nạp shop.vnggames.com & bảng UID trong game -> tool đối chiếu 2 UID`,
        expected: 'Game load vào #layaCanvas bình thường, mở được tab nạp và UID trong game trùng khớp với ID nhân vật trên trang nạp',
      });

      console.log(`\n====================================================================`);
      console.log(`[${cfg.gameTitle}] Dang dang nhap bang tai khoan: ${username} (${source})`);
      console.log(`====================================================================`);

      await loginViaHeader(page, username, password);
      await page.goto(`/play/${cfg.slug}`);

      await expect(page.locator('header').getByRole('link', { name: /Hướng dẫn nạp/i }).first()).toBeVisible({
        timeout: 20_000,
      });
      const gameIframeEl = page.locator('iframe').first();
      console.log(`[${cfg.gameTitle}] Dang cho server game tai khung game & #layaCanvas (toi da 120s)...`);
      await expect(gameIframeEl).toBeVisible({ timeout: 60_000 });

      const gameFrame = page.frameLocator('iframe').first();
      const canvas = gameFrame.locator('#layaCanvas');
      await expect(canvas).toBeVisible({ timeout: 120_000 });

      let matched = false;
      let matchModeNote = '';
      let shopCharacterId = '';
      let lastOcrCandidates: string[] = [];
      let lastClipboard = '';
      let shopPage: Page | undefined;

      for (let attempt = 1; attempt <= 5; attempt++) {
        const signal = await waitForUserReady(page, cfg.gameTitle, cfg.uidHint);
        if (signal.toLowerCase() === 'fail') {
          break;
        }

        shopPage = findShopPage(context, cfg.shopPathPattern);
        if (!shopPage) {
          console.log(
            `\n[Canh bao] Chua thay tab trang nap (shop.vnggames.com) dang mo! Hay mo trang nap tu trong game roi thu lai (lan ${attempt}/5).`,
          );
          continue;
        }

        // 1) Doc ID nhan vat tren tab shop.vnggames.com + chup anh bang chung
        await shopPage.bringToFront();
        await shopPage.waitForTimeout(400);
        shopCharacterId = await extractShopCharacterId(shopPage);

        const shopShotPath = testInfo.outputPath(`evidence-shop-${cfg.slug}.png`);
        await shopPage.screenshot({ path: shopShotPath });
        await testInfo.attach(`shop-${cfg.slug}`, { path: shopShotPath, contentType: 'image/png' });

        // 2) Quay lai tab game + chup anh bang chung + doc UID bang Clipboard + OCR 3x (crop theo ty le -> fallback toan canvas)
        await page.bringToFront();
        await page.waitForTimeout(400);

        const gameShotPath = testInfo.outputPath(`evidence-game-${cfg.slug}.png`);
        await page.screenshot({ path: gameShotPath });
        await testInfo.attach(`profile-${cfg.slug}`, { path: gameShotPath, contentType: 'image/png' });

        const browserClipboard = await page
          .evaluate(async () => {
            try {
              return await navigator.clipboard.readText();
            } catch {
              return '';
            }
          })
          .catch(() => '');
        const osClipboard = readWindowsClipboard();
        lastClipboard = `${browserClipboard} ${osClipboard}`.trim();

        const matchedByClipboard = lastClipboard.includes(shopCharacterId);
        let matchedByOcr = false;
        matchModeNote = matchedByClipboard ? 'Clipboard (exact)' : '';
        const allOcrCandidates = new Set<string>();

        if (!matchedByClipboard) {
          const canvasBox = await canvas.boundingBox().catch(() => null);
          if (canvasBox && canvasBox.width > 50 && canvasBox.height > 50) {
            // Quet 1: Vung crop theo ty le chinh xac cua tung game (ca che do nen sang & nen toi)
            const targetedClip = {
              x: Math.max(0, Math.round(canvasBox.x + canvasBox.width * cfg.uidBoxRatio.x)),
              y: Math.max(0, Math.round(canvasBox.y + canvasBox.height * cfg.uidBoxRatio.y)),
              width: Math.max(10, Math.round(canvasBox.width * cfg.uidBoxRatio.width)),
              height: Math.max(10, Math.round(canvasBox.height * cfg.uidBoxRatio.height)),
            };
            const targetedPath = testInfo.outputPath(`uid-ocr-crop-${cfg.slug}.png`);
            const targetedOcr = await readUidFromCanvasRegion(page, targetedClip, targetedPath);
            targetedOcr.candidates.forEach((c) => allOcrCandidates.add(c));
            const targetedMatch = isOcrUidMatch(shopCharacterId, targetedOcr.candidates, targetedOcr.rawText);
            if (targetedMatch.matched) {
              matchedByOcr = true;
              matchModeNote =
                targetedMatch.mode === 'exact'
                  ? 'OCR crop (exact)'
                  : `OCR crop (${targetedMatch.detail}: ${targetedMatch.matchedValue})`;
            }

            // Quet 2 (du phong): Neu vung crop chua khop, quet toan bo khung #layaCanvas
            if (!matchedByOcr) {
              const fullCanvasClip = {
                x: Math.max(0, Math.round(canvasBox.x)),
                y: Math.max(0, Math.round(canvasBox.y)),
                width: Math.max(10, Math.round(canvasBox.width)),
                height: Math.max(10, Math.round(canvasBox.height)),
              };
              const fullPath = testInfo.outputPath(`uid-ocr-full-${cfg.slug}.png`);
              const fullOcr = await readUidFromCanvasRegion(page, fullCanvasClip, fullPath);
              fullOcr.candidates.forEach((c) => allOcrCandidates.add(c));
              const fullMatch = isOcrUidMatch(shopCharacterId, fullOcr.candidates, fullOcr.rawText);
              if (fullMatch.matched) {
                matchedByOcr = true;
                matchModeNote =
                  fullMatch.mode === 'exact'
                    ? 'OCR full (exact)'
                    : `OCR full (${fullMatch.detail}: ${fullMatch.matchedValue})`;
              }
            }
          }
        }

        lastOcrCandidates = Array.from(allOcrCandidates);
        matched = matchedByClipboard || matchedByOcr;

        console.log(`\n[${cfg.gameTitle}] Ket qua doi chieu UID (lan ${attempt}):`);
        console.log(`  - Tai khoan:     ${username} (${source})`);
        console.log(`  - Shop UID:      ${shopCharacterId}`);
        console.log(`  - OCR Ingame:    [${lastOcrCandidates.join(', ')}]`);
        console.log(`  - Clipboard:     ${lastClipboard || '(trong)'}`);
        console.log(`  - Ket luan:      ${matched ? `TRUNG KHOP - ${matchModeNote} (PASS)` : 'CHUA KHOP'}`);

        if (matched) {
          break;
        }

        console.log(
          `\n[Goi y] Neu ban chua mo dung bang UID hoac OCR doc chua ro, hay mo lai bang UID (hoac bam Copy UID trong game) roi bam nut xanh / Enter de thu lai, hoac go "fail" + Enter de ghi nhan FAIL.`,
        );
      }

      testInfo.annotations.push({
        type: 'uat_note',
        description: `Acc=${username} (${source}) | Shop ID=${shopCharacterId} | Match=${matchModeNote || 'FAIL'} | OCR=[${lastOcrCandidates.join(',')}] | Clipboard=${lastClipboard}`,
      });

      expect(
        matched,
        `UID khong khop! Shop ID=${shopCharacterId}, OCR=[${lastOcrCandidates.join(', ')}], Clipboard="${lastClipboard}"`,
      ).toBe(true);

      await shopPage?.close().catch(() => undefined);
    });
  }
});
