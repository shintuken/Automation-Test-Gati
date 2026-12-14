import { test, expect, Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import {
  annotateUat,
  getRegisterAccountInfo,
  loadLastRegisteredAccount,
  logoutFromHeader,
  RegisterCandidate,
  saveLastRegisteredAccount,
} from '../src/utils/gati-helpers';

const SKIP_OTP = process.env.RUN_OTP_TESTS === 'false';
const OTP_DROP_FILE = path.resolve(process.cwd(), '.otp-code.txt');

let lastRegisteredAccount: RegisterCandidate | null = null;

function loadForgotPassUsername(fallbackUsername: string): string {
  if (lastRegisteredAccount?.username) {
    return lastRegisteredAccount.username;
  }
  const saved = loadLastRegisteredAccount();
  return saved?.username || fallbackUsername;
}

export async function submitRegisterWithRetry(
  popup: Page,
  candidates: RegisterCandidate[],
  password: string,
): Promise<RegisterCandidate> {
  await expect(popup.locator('#username')).toBeVisible({ timeout: 10_000 });
  await popup.locator('#password').fill(password);
  await popup.locator('#confirm').fill(password);

  const termsCb = popup.locator('#consent_terms_of_service');
  if (!(await termsCb.isChecked())) {
    await termsCb.check({ force: true });
  }

  for (let idx = 0; idx < candidates.length; idx++) {
    const candidate = candidates[idx];
    await popup.locator('#username').fill(candidate.username);
    await popup.waitForTimeout(300);

    const postPromise = popup
      .waitForResponse(
        (res) => res.request().method() === 'POST' && res.url().includes('acc.fang.vn'),
        { timeout: 15_000 },
      )
      .catch(() => null);

    await popup.locator('#registerBtn').click();
    await postPromise;

    // Cho toi da 3s xem co chuyen sang /login/phone/otp khong
    const movedToOtp = await popup
      .waitForURL(/\/login\/phone\/otp/, { timeout: 3_000 })
      .then(() => true)
      .catch(() => false);

    if (movedToOtp) {
      return candidate;
    }

    const isDup = await popup
      .getByText(/Tên đăng nhập đã tồn tại|tài khoản đã tồn tại|already exists/i)
      .first()
      .isVisible()
      .catch(() => false);

    if (isDup) {
      const next = candidates[idx + 1];
      if (!next) {
        throw new Error(`Da thu toi da ${idx + 1} tai khoan nhung tat ca deu da ton tai.`);
      }
      console.log(`[Register] Tai khoan "${candidate.username}" da ton tai -> thu lai voi "${next.username}"...`);
      continue;
    }

    throw new Error(`Khong chuyen sang man hinh OTP va khong thay thong bao trung tai khoan khi thu "${candidate.username}".`);
  }

  throw new Error('Het danh sach tai khoan thu lai.');
}

async function waitForAndFillOtpIfDropped(
  popup: Page,
  getInputs: () => ReturnType<Page['locator']>,
  doneCondition: () => Promise<boolean>,
  label: string,
): Promise<void> {
  if (fs.existsSync(OTP_DROP_FILE)) {
    fs.unlinkSync(OTP_DROP_FILE);
  }

  const presetOtp = (process.env.OTP_CODE || '').trim();
  if (/^\d{6}$/.test(presetOtp)) {
    const inputs = getInputs();
    for (let i = 0; i < 6; i++) {
      await inputs.nth(i).fill(presetOtp[i]);
    }
    return;
  }

  console.log(`\n[${label}] Dang cho ma OTP 6 so (nhap truc tiep tren cua so Edge hoac gui qua chat)...`);
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    if (await doneCondition()) {
      return;
    }
    if (fs.existsSync(OTP_DROP_FILE)) {
      const code = fs.readFileSync(OTP_DROP_FILE, 'utf8').trim();
      fs.unlinkSync(OTP_DROP_FILE);
      if (/^\d{6}$/.test(code)) {
        const inputs = getInputs();
        for (let i = 0; i < 6; i++) {
          await inputs.nth(i).fill(code[i]);
        }
        return;
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`[${label}] Qua thoi gian cho OTP (300s).`);
}

test.describe.serial('OTP Flows: Đăng Ký Tài Khoản Mới & Quên Mật Khẩu', () => {
  test.setTimeout(360_000);

  test.skip(SKIP_OTP, 'Bo qua vi RUN_OTP_TESTS=false');

  test('TC-OTP-01: Đăng ký mới tài khoản format test<ddmmyy> (+ hậu tố a..h nếu trùng) + OTP SĐT 0389957209', async ({
    page,
  }, testInfo) => {
    const { candidates, registerPassword, phone } = getRegisterAccountInfo();

    await page.goto('/');
    const [popup] = await Promise.all([
      page.waitForEvent('popup', { timeout: 20_000 }),
      page.locator('header').getByRole('button', { name: 'Đăng nhập' }).click(),
    ]);

    await popup.waitForLoadState('load');
    await popup.waitForLoadState('networkidle').catch(() => undefined);
    await popup.locator('div.register-link > a').click();
    await popup.waitForURL(/\/register/);
    await popup.waitForLoadState('load');

    // Dong y dieu khoan du lieu ca nhan (neu hien thi man hinh #purposesList)
    const privacyBtn = popup.locator('#privacyConfirmBtn');
    const hasPrivacyModal = await privacyBtn
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false);

    if (hasPrivacyModal) {
      const labels = popup.locator('#purposesList label');
      const count = await labels.count();
      for (let i = 0; i < count; i++) {
        const cb = labels.nth(i).locator('input[type="checkbox"]');
        const isDisabled = await cb.isDisabled().catch(() => false);
        if (!isDisabled && !(await cb.isChecked())) {
          await labels.nth(i).click();
        }
      }
      await privacyBtn.click();
      await expect(privacyBtn).toBeHidden({ timeout: 10_000 });
    }

    const chosen = await submitRegisterWithRetry(popup, candidates, registerPassword);
    lastRegisteredAccount = chosen;
    saveLastRegisteredAccount({
      ...chosen,
      password: registerPassword,
      createdAt: new Date().toISOString(),
    });

    annotateUat(testInfo, {
      module: 'Đăng Ký - SĐT',
      action: `Đăng ký tài khoản ${chosen.username} (MK đăng ký: ${registerPassword}), SĐT ${phone}, nhập OTP, điền tên hiển thị "${chosen.displayName}"`,
      expected: 'Tạo tài khoản thành công, hoàn tất hồ sơ và quay về gati.vn ở trạng thái đã đăng nhập',
      note: `Account: ${chosen.username} | Phone: ${phone}`,
    });

    // Man hinh nhap SDT nhan OTP
    await popup.waitForLoadState('load');
    await popup.locator('input').first().fill(phone);
    await popup.waitForTimeout(300);
    await popup.getByRole('button', { name: 'Tiếp theo' }).click();

    // Cho nhap 6 so OTP
    await expect(popup.locator('#code1')).toBeVisible({ timeout: 15_000 });
    let popupClosed = false;
    const closePromise = popup.waitForEvent('close', { timeout: 300_000 }).then(() => {
      popupClosed = true;
    });

    await waitForAndFillOtpIfDropped(
      popup,
      () => popup.locator('#code1, #code2, #code3, #code4, #code5, #code6'),
      async () => popupClosed || popup.isClosed(),
      'OTP DANG KY',
    );
    await closePromise;

    // Quay lai gati.vn: dien Ho so nguoi dung (Ten hien thi + Ngay sinh >= 16 tuoi)
    const displayNameInput = page.getByPlaceholder('Nhập tên hiển thị');
    await expect(displayNameInput).toBeVisible({ timeout: 20_000 });
    await displayNameInput.fill(chosen.displayName);

    const dobTrigger = page.getByRole('button', { name: /Ngày sinh/i });
    const hasDob = await dobTrigger
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (hasDob) {
      await dobTrigger.click();
      // Chon mot ngay chua bi select san (react-day-picker click vao ngay dang .rdp-selected se bi bo chon)
      const unselectedDay = page.locator('table td:not(.rdp-selected) button').filter({ hasText: /^\d+$/ }).first();
      await expect(unselectedDay).toBeVisible({ timeout: 5_000 });
      await unselectedDay.click();
      await page.locator('form').first().click({ position: { x: 10, y: 10 }, force: true });
    }

    const saveBtn = page.getByRole('button', { name: 'Lưu thay đổi' });
    await saveBtn.click();
    await expect(displayNameInput).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0, { timeout: 15_000 });

    await expect(page.locator('header').getByRole('button', { name: 'Đăng nhập' })).toHaveCount(0, {
      timeout: 20_000,
    });

    // Dang xuat de chuan bi cho buoc Quen mat khau ngay sau do
    await logoutFromHeader(page);
  });

  test('TC-OTP-02: Quên mật khẩu với tài khoản vừa đăng ký + OTP + đăng nhập lại', async ({ page }, testInfo) => {
    const { username: fallbackUser, displayName: fallbackDisplay, resetPassword, phone } = getRegisterAccountInfo();
    const username = loadForgotPassUsername(fallbackUser);

    annotateUat(testInfo, {
      module: 'Quên Mật Khẩu',
      action: `Quên mật khẩu cho ${username} / ${phone}, nhập OTP, đặt lại mật khẩu mới (${resetPassword}) và đăng nhập lại`,
      expected: 'Đổi mật khẩu thành công và đăng nhập lại được vào gati.vn',
      note: `Account: ${username} | Reset PW: ${resetPassword}`,
    });

    await page.goto('/');
    const [popup] = await Promise.all([
      page.waitForEvent('popup', { timeout: 20_000 }),
      page.locator('header').getByRole('button', { name: 'Đăng nhập' }).click(),
    ]);

    await popup.waitForLoadState('load');
    await popup.waitForLoadState('networkidle').catch(() => undefined);
    await popup.locator('div.forgot-link-wrap > a').click();
    await popup.waitForURL(/\/forgot-password/);
    await popup.waitForLoadState('load');

    await popup.locator('#username').fill(username);
    await popup.locator('#phone').fill(phone);
    await popup.waitForTimeout(300);
    await popup.locator('#submitBtn').click();

    await popup.waitForURL(/\/forgot-password\/verify/, { timeout: 20_000 });
    await expect(popup.locator('#otpGroup input').first()).toBeVisible({ timeout: 15_000 });

    await waitForAndFillOtpIfDropped(
      popup,
      () => popup.locator('#otpGroup input'),
      async () => /\/reset-password/.test(popup.url()),
      'OTP QUEN MAT KHAU',
    );

    // Neu trang chua tu chuyen sau khi nhap du 6 so thi bam them nut Xac nhan
    const confirmOtpBtn = popup.getByRole('button', { name: 'Xác nhận' });
    if (
      !/\/reset-password/.test(popup.url()) &&
      (await confirmOtpBtn.isVisible({ timeout: 1_500 }).catch(() => false))
    ) {
      await confirmOtpBtn.click().catch(() => undefined);
    }

    await popup.waitForURL(/\/reset-password/, { timeout: 300_000 });
    await popup.waitForLoadState('load');
    await popup.locator('#newPassword').fill(resetPassword);
    await popup.locator('#confirmPassword').fill(resetPassword);
    await popup.waitForTimeout(300);
    await popup.locator('#resetBtn').click();

    // Quay lai man hinh login va dang nhap kiem tra bang mat khau moi (thanh123)
    await popup.waitForURL(/\/login/, { timeout: 20_000 });
    await popup.waitForLoadState('load');
    await popup.waitForLoadState('networkidle').catch(() => undefined);
    await popup.locator('#username').fill(username);
    await popup.locator('#password').fill(resetPassword);
    await popup.waitForTimeout(400);

    const closePromise = popup.waitForEvent('close', { timeout: 60_000 });
    await popup.locator('#loginForm button, button[type="submit"]').first().click();
    await closePromise;

    await expect(page.locator('header').getByRole('button', { name: 'Đăng nhập' })).toHaveCount(0, {
      timeout: 20_000,
    });

    // Cap nhat lai .last-registered.json voi mat khau moi sau khi doi de cac buoc login/ingame dung dung MK
    const prevSaved = loadLastRegisteredAccount();
    saveLastRegisteredAccount({
      username,
      displayName: lastRegisteredAccount?.displayName || prevSaved?.displayName || fallbackDisplay,
      password: resetPassword,
      createdAt: prevSaved?.createdAt || new Date().toISOString(),
    });
  });
});
