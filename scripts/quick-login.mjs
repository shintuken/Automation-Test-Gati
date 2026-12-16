import { chromium } from '@playwright/test';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const LAST_REGISTERED_FILE = path.resolve(process.cwd(), '.last-registered.json');

function getCredentials() {
  if (fs.existsSync(LAST_REGISTERED_FILE)) {
    try {
      const saved = JSON.parse(fs.readFileSync(LAST_REGISTERED_FILE, 'utf8'));
      if (saved?.username) {
        const password =
          saved.password?.trim() ||
          process.env.GATI_RESET_PASSWORD?.trim() ||
          process.env.GATI_TEST_PASSWORD?.trim() ||
          'thanh123';
        return { username: saved.username, password, source: '.last-registered.json' };
      }
    } catch {
      // ignore corrupt json
    }
  }

  const username = process.env.GATI_TEST_USERNAME?.trim() || '';
  const password = process.env.GATI_TEST_PASSWORD?.trim() || '';
  if (!username || !password) {
    throw new Error('Khong tim thay tai khoan trong .last-registered.json hoac .env');
  }
  return { username, password, source: '.env (mac dinh)' };
}

async function main() {
  const baseUrl = process.env.GATI_BASE_URL?.trim() || 'https://gati.vn';
  const { username, password, source } = getCredentials();

  console.log(`\n[Quick Login] Mo Edge & dang nhap: ${username} (nguon: ${source})`);
  console.log(`[Quick Login] Trang: ${baseUrl}`);

  const browser = await chromium.launch({
    channel: 'msedge',
    headless: false,
    args: ['--start-maximized'],
  });

  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    const loginBtn = page.locator('header').getByRole('button', { name: 'Đăng nhập' });
    await loginBtn.waitFor({ state: 'visible', timeout: 20_000 });

    const [popup] = await Promise.all([
      page.waitForEvent('popup', { timeout: 20_000 }),
      loginBtn.click(),
    ]);

    await popup.waitForLoadState('load');
    await popup.locator('#username').waitFor({ state: 'visible', timeout: 15_000 });
    await popup.locator('#username').fill(username);
    await popup.locator('#password').fill(password);
    await popup.waitForTimeout(350);

    const closePromise = popup.waitForEvent('close', { timeout: 60_000 });
    await popup.locator('#loginForm button, button[type="submit"]').first().click();
    await closePromise;

    await page.locator('header').getByRole('button', { name: 'Đăng nhập' }).waitFor({
      state: 'detached',
      timeout: 20_000,
    });

    console.log(`\n[OK] Da dang nhap thanh cong tai khoan "${username}"!`);
    console.log('Cua so Edge se GIU MO de ban thao tac tu do. Dong cua so Edge (hoac Ctrl+C) khi xong.\n');
  } catch (err) {
    console.error('[Quick Login] Loi:', err?.message || err);
    console.log('Giu cua so Edge mo de ban kiem tra thu cong. Dong Edge khi xong.');
  }

  await new Promise((resolve) => {
    browser.on('disconnected', resolve);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
