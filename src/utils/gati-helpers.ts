import { expect, Locator, Page, TestInfo } from '@playwright/test';
import fs from 'fs';
import path from 'path';

export const LAST_REGISTERED_FILE = path.resolve(process.cwd(), '.last-registered.json');

export interface LastRegisteredAccount {
  username: string;
  displayName: string;
  password?: string;
  createdAt?: string;
}

export function saveLastRegisteredAccount(account: LastRegisteredAccount): void {
  fs.writeFileSync(LAST_REGISTERED_FILE, JSON.stringify(account, null, 2), 'utf8');
}

export function loadLastRegisteredAccount(): LastRegisteredAccount | null {
  if (!fs.existsSync(LAST_REGISTERED_FILE)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(LAST_REGISTERED_FILE, 'utf8'));
    if (parsed?.username) return parsed as LastRegisteredAccount;
  } catch {
    // ignore corrupt cache
  }
  return null;
}

export function getActiveTestCredentials(): {
  username: string;
  password: string;
  source: 'last-registered' | 'default-env';
} {
  const lastReg = loadLastRegisteredAccount();
  if (lastReg?.username) {
    const password =
      lastReg.password?.trim() ||
      process.env.GATI_RESET_PASSWORD?.trim() ||
      process.env.GATI_TEST_PASSWORD?.trim() ||
      'thanh123';
    return { username: lastReg.username, password, source: 'last-registered' };
  }

  const { username, password } = getEnvCredentials();
  return { username, password, source: 'default-env' };
}

export function getIngameCredentialsAndMode(): {
  username: string;
  password: string;
  mode: 'new_account' | 'existing_account';
  source: 'last-registered' | 'default-env';
} {
  const active = getActiveTestCredentials();
  if (active.source === 'last-registered') {
    const mode =
      (process.env.INGAME_ACCOUNT_MODE_FORCE as 'new_account' | 'existing_account' | undefined) ||
      'new_account';
    return { ...active, mode };
  }

  const mode =
    (process.env.INGAME_ACCOUNT_MODE as 'new_account' | 'existing_account' | undefined) ||
    'existing_account';
  return { ...active, mode };
}

export interface UatMeta {
  module: string;
  action: string;
  expected: string;
  actualPass?: string;
  note?: string;
}

export function annotateUat(testInfo: TestInfo, meta: UatMeta): void {
  testInfo.annotations.push(
    { type: 'uat_module', description: meta.module },
    { type: 'uat_action', description: meta.action },
    { type: 'uat_expected', description: meta.expected },
    { type: 'uat_actual_pass', description: meta.actualPass || 'Hiển thị đúng' },
    { type: 'uat_note', description: meta.note || '' },
  );
}

export function getEnvCredentials(): { username: string; password: string } {
  const username = process.env.GATI_TEST_USERNAME || '';
  const password = process.env.GATI_TEST_PASSWORD || '';
  if (!username || !password) {
    throw new Error('Thieu GATI_TEST_USERNAME hoac GATI_TEST_PASSWORD trong file .env');
  }
  return { username, password };
}

export interface RegisterCandidate {
  username: string;
  displayName: string;
}

export function getDateSuffix(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  return `${dd}${mm}${yy}`;
}

export function getRegisterAccountInfo(): {
  username: string;
  displayName: string;
  password: string;
  registerPassword: string;
  resetPassword: string;
  phone: string;
  candidates: RegisterCandidate[];
} {
  const dateSuffix = getDateSuffix();
  const baseUser = `test${dateSuffix}`;
  const baseDisplay = `test ${dateSuffix}`;

  const firstUser = process.env.GATI_REGISTER_USERNAME?.trim() || baseUser;
  const firstDisplay = process.env.GATI_REGISTER_DISPLAY_NAME?.trim() || baseDisplay;
  const registerPassword = process.env.GATI_REGISTER_PASSWORD?.trim() || 'thanh1234';
  const resetPassword = process.env.GATI_RESET_PASSWORD?.trim() || 'thanh123';
  const phone = process.env.GATI_OTP_PHONE?.trim() || '0389957209';

  // Thu lan luot: ten goc, sau do them hau to a..h (toi da 8 lan thu lai)
  const retrySuffixes = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const candidates: RegisterCandidate[] = [{ username: firstUser, displayName: firstDisplay }];
  const seen = new Set<string>([firstUser.toLowerCase()]);

  for (const suffix of retrySuffixes) {
    if (candidates.length >= 1 + 8) break;
    const candidateUser = `${baseUser}${suffix}`;
    if (!seen.has(candidateUser.toLowerCase())) {
      seen.add(candidateUser.toLowerCase());
      candidates.push({
        username: candidateUser,
        displayName: `${baseDisplay}${suffix}`,
      });
    }
  }

  return {
    username: firstUser,
    displayName: firstDisplay,
    password: registerPassword,
    registerPassword,
    resetPassword,
    phone,
    candidates,
  };
}

export function getDeleteAccountInfo(): {
  username: string;
  displayName: string;
  password: string;
  phone: string;
  candidates: RegisterCandidate[];
} {
  const dateSuffix = getDateSuffix();
  const baseUser = `test${dateSuffix}delacc`;
  const baseDisplay = `test ${dateSuffix} delacc`;
  const password = process.env.GATI_REGISTER_PASSWORD?.trim() || 'thanh1234';
  const phone = process.env.GATI_OTP_PHONE?.trim() || '0389957209';

  const retrySuffixes = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const candidates: RegisterCandidate[] = [{ username: baseUser, displayName: baseDisplay }];
  for (const suffix of retrySuffixes) {
    candidates.push({
      username: `${baseUser}${suffix}`,
      displayName: `${baseDisplay}${suffix}`,
    });
  }

  return {
    username: baseUser,
    displayName: baseDisplay,
    password,
    phone,
    candidates,
  };
}

/**
 * Chon nam va ngay trong Radix / react-day-picker popover cua gati.vn
 */
export async function pickDateInRadixCalendar(
  page: Page,
  trigger: Locator,
  targetYear?: string,
  targetDay?: string,
): Promise<void> {
  await trigger.click();
  const pop = page.locator('[data-slot="popover-content"]').last();
  await expect(pop).toBeVisible({ timeout: 8_000 });

  if (targetYear) {
    const yearBtn = pop.locator('button').filter({ hasText: /^\d{4}$/ }).first();
    if ((await yearBtn.count()) > 0) {
      const currentYear = (await yearBtn.innerText()).trim();
      if (currentYear !== targetYear) {
        await yearBtn.click();
        await page.waitForTimeout(300);
        const targetYearBtn = pop.getByRole('button', { name: targetYear, exact: true }).first();
        if ((await targetYearBtn.count()) > 0) {
          await targetYearBtn.scrollIntoViewIfNeeded().catch(() => undefined);
          await targetYearBtn.click();
        } else {
          const txtYear = pop.getByText(targetYear, { exact: true }).first();
          await txtYear.scrollIntoViewIfNeeded().catch(() => undefined);
          await txtYear.click();
        }
        await page.waitForTimeout(300);
      }
    }
  }

  const dayBtn = targetDay
    ? pop.locator('table td button').filter({ hasText: new RegExp(`^${targetDay}$`) }).first()
    : pop.locator('table td:not(.rdp-selected) button').filter({ hasText: /^\d+$/ }).first();
  await expect(dayBtn).toBeVisible({ timeout: 5_000 });
  await dayBtn.click();
  await page.waitForTimeout(250);
}

/**
 * Cho nguoi dung nhap ma OTP 6 so vao o input don tren gati.vn (hoac qua file .otp-code.txt / env OTP_CODE)
 */
export async function waitForSingleOtpInput(
  page: Page,
  inputLocator: Locator,
  isDoneFn: () => Promise<boolean>,
  label: string,
  onFilled?: () => Promise<void>,
): Promise<void> {
  const otpDropFile = path.resolve(process.cwd(), '.otp-code.txt');
  if (fs.existsSync(otpDropFile)) {
    fs.unlinkSync(otpDropFile);
  }

  const presetOtp = (process.env.OTP_CODE || '').trim();
  if (/^\d{6}$/.test(presetOtp)) {
    await inputLocator.fill(presetOtp);
    if (onFilled) await onFilled();
    return;
  }

  console.log(`\n[${label}] Dang cho ma OTP 6 so (nhap truc tiep tren cua so Edge hoac gui qua .otp-code.txt)...`);
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    if (await isDoneFn()) {
      return;
    }

    if (fs.existsSync(otpDropFile)) {
      const code = fs.readFileSync(otpDropFile, 'utf8').trim();
      fs.unlinkSync(otpDropFile);
      if (/^\d{6}$/.test(code)) {
        await inputLocator.fill(code);
        if (onFilled) await onFilled();
        return;
      }
    }

    const currentVal = await inputLocator.inputValue().catch(() => '');
    if (/^\d{6}$/.test(currentVal.trim())) {
      if (onFilled) await onFilled();
      await page.waitForTimeout(400);
      if (await isDoneFn()) return;
    }

    await page.waitForTimeout(500);
  }

  throw new Error(`[${label}] Qua thoi gian cho OTP (300s).`);
}

/**
 * Xu ly popup dang nhap SSO tren acc.fang.vn sau khi bam nut kich hoat tren gati.vn
 */
export async function completeSsoLoginPopup(
  page: Page,
  triggerClick: () => Promise<void>,
  username: string,
  password: string,
): Promise<void> {
  const [popup] = await Promise.all([
    page.waitForEvent('popup', { timeout: 20_000 }),
    triggerClick(),
  ]);

  await popup.waitForLoadState('load');
  await popup.waitForLoadState('networkidle').catch(() => undefined);
  await expect(popup.locator('#username')).toBeVisible({ timeout: 15_000 });
  await popup.locator('#username').fill(username);
  await popup.locator('#password').fill(password);
  await popup.waitForTimeout(400);

  const closePromise = popup.waitForEvent('close', { timeout: 60_000 });
  await popup.locator('#loginForm button, button[type="submit"]').first().click();
  await closePromise;

  // Cho gati.vn cap nhat lai trang thai da dang nhap
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await expect(page.locator('header').getByRole('button', { name: 'Đăng nhập' })).toHaveCount(0, {
    timeout: 20_000,
  });
}

export async function loginViaHeader(page: Page, username: string, password: string): Promise<void> {
  await page.goto('/');
  const loginBtn = page.locator('header').getByRole('button', { name: 'Đăng nhập' });
  await expect(loginBtn).toBeVisible();
  await completeSsoLoginPopup(page, () => loginBtn.click(), username, password);
}

export async function loginViaAuthModal(
  page: Page,
  triggerModalClick: () => Promise<void>,
  username: string,
  password: string,
): Promise<void> {
  await triggerModalClick();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 10_000 });

  const confirmLoginBtn = dialog.getByRole('button', { name: 'Đăng nhập' });
  await expect(confirmLoginBtn).toBeVisible();
  await completeSsoLoginPopup(page, () => confirmLoginBtn.click(), username, password);
}

export async function logoutFromHeader(page: Page): Promise<void> {
  const userAvatarTrigger = page.locator('header > div').nth(1).locator('div > span, button').first();
  await expect(userAvatarTrigger).toBeVisible({ timeout: 10_000 });
  await userAvatarTrigger.click();

  const logoutBtn = page.locator('#sidebar-logout');
  await expect(logoutBtn).toBeVisible({ timeout: 10_000 });
  await logoutBtn.click();

  await expect(page.locator('header').getByRole('button', { name: 'Đăng nhập' })).toBeVisible({
    timeout: 15_000,
  });
}
