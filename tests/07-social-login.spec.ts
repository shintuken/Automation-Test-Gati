import { test, expect, chromium, BrowserContext, Page, TestInfo } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { annotateUat, logoutFromHeader } from '../src/utils/gati-helpers';

const SIGNAL_FILE = path.resolve(process.cwd(), '.social-signal.txt');
const SOCIAL_PROFILE_DIR = path.resolve(process.cwd(), '.auth', 'social-edge-profile');

function clearSignalFile(): void {
  try {
    if (fs.existsSync(SIGNAL_FILE)) {
      fs.unlinkSync(SIGNAL_FILE);
    }
  } catch {
    // ignore
  }
}

function consumeSignal(): 'skip' | 'fail' | '' {
  if (!fs.existsSync(SIGNAL_FILE)) return '';
  try {
    const raw = fs.readFileSync(SIGNAL_FILE, 'utf8').trim().toLowerCase();
    fs.unlinkSync(SIGNAL_FILE);
    if (raw.startsWith('skip')) return 'skip';
    if (raw.startsWith('fail')) return 'fail';
  } catch {
    // ignore
  }
  return '';
}

async function launchStealthEdgeContext(): Promise<{ context: BrowserContext; page: Page }> {
  fs.mkdirSync(SOCIAL_PROFILE_DIR, { recursive: true });
  const baseURL = process.env.GATI_BASE_URL || 'https://gati.vn';
  const context = await chromium.launchPersistentContext(SOCIAL_PROFILE_DIR, {
    channel: 'msedge',
    headless: false,
    viewport: null,
    baseURL,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--disable-blink-features=AutomationControlled', '--start-maximized'],
  });
  const page = context.pages()[0] || (await context.newPage());
  return { context, page };
}

async function attachEvidence(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const shotPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: shotPath }).catch(() => undefined);
  if (fs.existsSync(shotPath)) {
    await testInfo.attach(name, { path: shotPath, contentType: 'image/png' });
  }
}

async function waitForSocialLoginComplete(page: Page, providerName: string): Promise<'ok' | 'skip'> {
  clearSignalFile();
  console.log(`\n====================================================================`);
  console.log(`[${providerName}] Dang cho ban hoan tat dang nhap & xac minh (neu co) tren cua so Edge...`);
  console.log(`  - Sau khi dang nhap xong, he thong tu nhan dien gati.vn da vao tai khoan.`);
  console.log(`  - Neu muon bo qua, go "skip" + Enter o terminal; bao loi thi go "fail" + Enter.`);
  console.log(`====================================================================`);

  const deadline = Date.now() + 270_000;
  while (Date.now() < deadline) {
    const sig = consumeSignal();
    if (sig === 'skip') return 'skip';
    if (sig === 'fail') {
      throw new Error(`[${providerName}] Nguoi test xac nhan FAIL qua terminal.`);
    }

    const loginBtnCount = await page
      .locator('header')
      .getByRole('button', { name: 'Đăng nhập' })
      .count()
      .catch(() => 1);
    const hasAvatar =
      (await page
        .locator('header > div')
        .nth(1)
        .locator('div > span, button')
        .count()
        .catch(() => 0)) > 0;

    if (loginBtnCount === 0 && hasAvatar) {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      return 'ok';
    }

    await page.waitForTimeout(500);
  }

  throw new Error(`[${providerName}] Qua thoi gian cho dang nhap (270s).`);
}

async function openSsoPopupLoggedOut(page: Page): Promise<Page> {
  await page.goto('/');
  await page.waitForLoadState('networkidle').catch(() => undefined);

  const loginBtn = page.locator('header').getByRole('button', { name: 'Đăng nhập' });
  if ((await loginBtn.count()) === 0) {
    await logoutFromHeader(page);
  }

  await expect(loginBtn).toBeVisible({ timeout: 15_000 });
  const [popup] = await Promise.all([
    page.waitForEvent('popup', { timeout: 20_000 }),
    loginBtn.click(),
  ]);
  await popup.waitForLoadState('load');
  await popup.waitForLoadState('networkidle').catch(() => undefined);
  await expect(popup.locator('#username')).toBeVisible({ timeout: 15_000 });
  return popup;
}

test.describe('Social Login: Google & Apple ID', () => {
  test.setTimeout(300_000);

  test('TC-SOCIAL-01: Đăng nhập bằng Google & Đăng xuất', async ({}, testInfo) => {
    annotateUat(testInfo, {
      module: 'Đăng Nhập Social',
      action: 'Mở popup đăng nhập bằng Edge stealth profile, bấm nút Google, người dùng đăng nhập Google -> kiểm tra vào gati.vn, mở /profile và đăng xuất',
      expected: 'Đăng nhập Google thành công, hiển thị hồ sơ trên /profile và đăng xuất bình thường',
    });

    const { context, page } = await launchStealthEdgeContext();
    try {
      const popup = await openSsoPopupLoggedOut(page);

      const googleFrameBtn = popup.locator('.google-btn-wrap iframe[title*="Google"], .google-btn-wrap iframe').first();
      const googleWrap = popup.locator('.google-btn-wrap').first();
      await expect(googleWrap).toBeVisible({ timeout: 15_000 });

      if ((await googleFrameBtn.count()) > 0) {
        await googleFrameBtn.click({ force: true });
      } else {
        await googleWrap.click({ force: true });
      }

      const status = await waitForSocialLoginComplete(page, 'Google Login');
      if (status === 'skip') {
        test.skip(true, 'Nguoi dung bo qua buoc dang nhap Google');
      }

      await page.goto('/profile');
      await expect(page.getByText('Thông tin cá nhân').first()).toBeVisible({ timeout: 15_000 });
      await attachEvidence(page, testInfo, 'profile-google-login');
      await logoutFromHeader(page);
    } finally {
      await attachEvidence(page, testInfo, 'evidence-google-final');
      await context.close().catch(() => undefined);
    }
  });

  test('TC-SOCIAL-02: Đăng nhập bằng Apple ID & Đăng xuất', async ({}, testInfo) => {
    annotateUat(testInfo, {
      module: 'Đăng Nhập Social',
      action: 'Mở popup đăng nhập bằng Edge stealth profile, bấm nút Apple ID, người dùng đăng nhập Apple ID -> kiểm tra vào gati.vn, mở /profile và đăng xuất',
      expected: 'Đăng nhập Apple ID thành công, hiển thị hồ sơ trên /profile và đăng xuất bình thường',
    });

    const { context, page } = await launchStealthEdgeContext();
    try {
      const popup = await openSsoPopupLoggedOut(page);

      const appleBtn = popup.locator('#apple-signin-btn');
      await expect(appleBtn).toBeVisible({ timeout: 15_000 });
      await appleBtn.click();

      const status = await waitForSocialLoginComplete(page, 'Apple ID Login');
      if (status === 'skip') {
        test.skip(true, 'Nguoi dung bo qua buoc dang nhap Apple ID');
      }

      await page.goto('/profile');
      await expect(page.getByText('Thông tin cá nhân').first()).toBeVisible({ timeout: 15_000 });
      await attachEvidence(page, testInfo, 'profile-apple-login');
      await logoutFromHeader(page);
    } finally {
      await attachEvidence(page, testInfo, 'evidence-apple-final');
      await context.close().catch(() => undefined);
    }
  });
});
