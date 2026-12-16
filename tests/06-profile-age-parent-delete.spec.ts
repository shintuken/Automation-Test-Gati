import { test, expect, Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import {
  annotateUat,
  getDateSuffix,
  getDeleteAccountInfo,
  loginViaHeader,
  pickDateInRadixCalendar,
  RegisterCandidate,
  waitForSingleOtpInput,
} from '../src/utils/gati-helpers';

const SKIP_OTP = process.env.RUN_OTP_TESTS === 'false';
const OTP_DROP_FILE = path.resolve(process.cwd(), '.otp-code.txt');

interface CreatedDeleteTestAccount {
  username: string;
  displayName: string;
  password: string;
}

let createdAccount: CreatedDeleteTestAccount | null = null;

async function submitRegisterPopupWithRetry(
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
      console.log(`[Profile-Register] "${candidate.username}" da ton tai -> thu lai voi "${next.username}"...`);
      continue;
    }

    throw new Error(`Khong chuyen sang man hinh OTP khi thu "${candidate.username}".`);
  }

  throw new Error('Het danh sach tai khoan thu lai.');
}

async function waitForSixBoxOtp(
  popup: Page,
  doneCondition: () => Promise<boolean>,
  label: string,
): Promise<void> {
  if (fs.existsSync(OTP_DROP_FILE)) {
    fs.unlinkSync(OTP_DROP_FILE);
  }

  const presetOtp = (process.env.OTP_CODE || '').trim();
  const inputs = popup.locator('#code1, #code2, #code3, #code4, #code5, #code6');
  if (/^\d{6}$/.test(presetOtp)) {
    for (let i = 0; i < 6; i++) {
      await inputs.nth(i).fill(presetOtp[i]);
    }
    return;
  }

  console.log(`\n[${label}] Dang cho ma OTP 6 so (nhap truc tiep tren cua so Edge)...`);
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    if (await doneCondition()) {
      return;
    }
    if (fs.existsSync(OTP_DROP_FILE)) {
      const code = fs.readFileSync(OTP_DROP_FILE, 'utf8').trim();
      fs.unlinkSync(OTP_DROP_FILE);
      if (/^\d{6}$/.test(code)) {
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

async function ensureLoggedIn(page: Page): Promise<CreatedDeleteTestAccount> {
  if (!createdAccount && process.env.GATI_DEL_USER?.trim()) {
    const u = process.env.GATI_DEL_USER.trim();
    createdAccount = {
      username: u,
      displayName: u,
      password: process.env.GATI_REGISTER_PASSWORD?.trim() || 'thanh1234',
    };
  }
  if (!createdAccount) {
    throw new Error('Chua co tai khoan tu TC-PROFILE-01. Hay chay toan bo file 06-profile-age-parent-delete.spec.ts.');
  }

  await page.goto('/');
  await page.waitForLoadState('networkidle').catch(() => undefined);
  const needLogin = (await page.locator('header').getByRole('button', { name: 'Đăng nhập' }).count()) > 0;
  if (needLogin) {
    await loginViaHeader(page, createdAccount.username, createdAccount.password);
  }
  return createdAccount;
}

test.describe.serial('Hồ sơ, Độ tuổi (<16 & <18), Phụ huynh & Xóa tài khoản', () => {
  test.setTimeout(360_000);

  test.skip(SKIP_OTP, 'Bo qua vi RUN_OTP_TESTS=false');

  test('TC-PROFILE-01: Đăng ký < 16 tuổi + Validate lỗi Form Phụ huynh + Điền đúng & OTP Phụ huynh', async ({
    page,
  }, testInfo) => {
    const { candidates, password, phone } = getDeleteAccountInfo();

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

    const chosen = await submitRegisterPopupWithRetry(popup, candidates, password);

    annotateUat(testInfo, {
      module: 'Hồ Sơ Phụ Huynh (<16t)',
      action: `Đăng ký ${chosen.username} với ngày sinh < 16 tuổi (2015), kiểm tra các case lỗi Form Phụ huynh, sau đó điền đúng (Cha, ${phone}) và xác thực OTP`,
      expected: 'Chặn các case thiếu/sai dữ liệu trên Form Phụ huynh; cho phép hoàn tất sau khi nhập đúng thông tin & OTP phụ huynh',
      note: `Account: ${chosen.username} | Parent Phone: ${phone}`,
    });

    await popup.waitForLoadState('load');
    await popup.locator('input').first().fill(phone);
    await popup.waitForTimeout(300);
    await popup.getByRole('button', { name: 'Tiếp theo' }).click();

    await expect(popup.locator('#code1')).toBeVisible({ timeout: 15_000 });
    let popupClosed = false;
    const closePromise = popup.waitForEvent('close', { timeout: 300_000 }).then(() => {
      popupClosed = true;
    });

    await waitForSixBoxOtp(
      popup,
      async () => popupClosed || popup.isClosed(),
      'OTP DANG KY (<16t)',
    );
    await closePromise;

    // Dien ten hien thi va chon ngay sinh < 16 tuoi (nam 2015)
    const displayNameInput = page.getByPlaceholder('Nhập tên hiển thị');
    await expect(displayNameInput).toBeVisible({ timeout: 20_000 });
    await displayNameInput.fill(chosen.displayName);

    const dobTrigger = page.getByRole('button', { name: /Ngày sinh/i });
    await expect(dobTrigger).toBeVisible({ timeout: 10_000 });
    await pickDateInRadixCalendar(page, dobTrigger, '2015', '10');
    await page.locator('form').first().click({ position: { x: 10, y: 10 }, force: true });

    await page.getByRole('button', { name: 'Lưu thay đổi' }).click();

    // Cho Form Ho so Phu huynh xuat hien
    const parentNameInput = page.getByPlaceholder('Nhập họ và tên người giám hộ');
    const parentPhoneInput = page.getByPlaceholder('Nhập số điện thoại người giám hộ');
    const confirmBtn = page.getByRole('button', { name: 'Xác nhận' }).first();
    await expect(parentNameInput).toBeVisible({ timeout: 15_000 });

    // --- Case sai 1: Bo trong tat ca truong -> bam Xac nhan ---
    await confirmBtn.click();
    await page.waitForTimeout(300);
    await expect(parentNameInput).toBeVisible();

    // --- Case sai 2: Ten khoang trang / 1 ky tu -> bam Xac nhan ---
    await parentNameInput.fill('   ');
    await confirmBtn.click();
    await page.waitForTimeout(250);
    await expect(parentNameInput).toBeVisible();

    await parentNameInput.fill('A');
    await confirmBtn.click();
    await page.waitForTimeout(250);
    await expect(parentNameInput).toBeVisible();

    // --- Case sai 3: SDT thieu so / co chu / sai dau so ---
    await parentNameInput.fill(chosen.displayName);
    const parentDobTrigger = page.getByRole('button', { name: /Ngày sinh/i }).first();
    await pickDateInRadixCalendar(page, parentDobTrigger);
    await page.locator('form').first().click({ position: { x: 10, y: 10 }, force: true });

    for (const invalidPhone of ['12345', '03899abc09', '9999999999']) {
      await parentPhoneInput.fill(invalidPhone);
      await confirmBtn.click();
      await page.waitForTimeout(250);
      await expect(parentNameInput).toBeVisible();
    }

    // --- Case sai 4: SDT dung nhung chua chon Quan he ---
    await parentPhoneInput.fill(phone);
    await confirmBtn.click();
    await page.waitForTimeout(300);
    await expect(parentNameInput).toBeVisible();

    // --- Case dung: Chon Quan he Cha & bam Xac nhan ---
    const chaLabel = page.locator('label', { hasText: /^Cha$/i }).first();
    const chaBtn = chaLabel.locator('button').first();
    if ((await chaBtn.count()) > 0) {
      await chaBtn.click();
    } else {
      await chaLabel.click();
    }
    await confirmBtn.click();

    // Cho man hinh nhap OTP phu huynh
    const parentOtpInput = page.locator('[role="dialog"][data-state="open"] input').first();
    await expect(parentOtpInput).toBeVisible({ timeout: 15_000 });

    const submitOtpBtn = page.getByRole('button', { name: 'Xác nhận' }).first();
    await waitForSingleOtpInput(
      page,
      parentOtpInput,
      async () => (await page.locator('[role="dialog"][data-state="open"]').count()) === 0,
      'OTP PHU HUYNH',
      async () => {
        if (await submitOtpBtn.isVisible().catch(() => false)) {
          await submitOtpBtn.click().catch(() => undefined);
        }
      },
    );

    if (await submitOtpBtn.isVisible().catch(() => false)) {
      await submitOtpBtn.click().catch(() => undefined);
    }

    await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('header').getByRole('button', { name: 'Đăng nhập' })).toHaveCount(0, {
      timeout: 20_000,
    });

    // Luu tam cho 3 test tiep theo trong file (KHONG ghi de .last-registered.json)
    createdAccount = {
      username: chosen.username,
      displayName: chosen.displayName,
      password,
    };
  });

  test('TC-AGE-01: Kiểm tra chặn game > 18 tuổi khi tài khoản chưa đủ tuổi (cả 3 game)', async ({
    page,
  }, testInfo) => {
    const acc = await ensureLoggedIn(page);

    const games = [
      { slug: 'tam-quoc-phan-cong', name: 'Tam Quốc Phản Công' },
      { slug: 'kiem-vu-phong-van', name: 'Kiếm Vũ Phong Vân' },
      { slug: 'than-ma-tu-tien', name: 'Thần Ma Tu Tiên' },
    ];

    annotateUat(testInfo, {
      module: 'Kiểm Tra Độ Tuổi (<18t)',
      action: `Dùng tài khoản ${acc.username} (<18t) mở cả 3 game: Tam Quốc Phản Công, Kiếm Vũ Phong Vân, Thần Ma Tu Tiên`,
      expected: 'Cả 3 game đều chặn không tải iframe game và hiện popup "Không thể tải game - Game này dành cho người chơi từ 18 tuổi"',
      note: `Account: ${acc.username}`,
    });

    for (const game of games) {
      await page.goto(`/play/${game.slug}`);
      const blockDialog = page.locator('[role="dialog"][data-state="open"], [role="alertdialog"]').last();
      await expect(blockDialog).toBeVisible({ timeout: 15_000 });
      await expect(blockDialog).toContainText('Không thể tải game');
      await expect(blockDialog).toContainText('Game này dành cho người chơi từ 18 tuổi');
      await expect(page.locator('iframe')).toHaveCount(0);

      const understoodBtn = blockDialog.getByRole('button', { name: 'Đã hiểu' });
      if ((await understoodBtn.count()) > 0) {
        await understoodBtn.click();
      }
    }
  });

  test('TC-PROFILE-02: Sửa hồ sơ (validate case sai, đổi tên, đổi ngày sinh 16-17t & >= 18t)', async ({
    page,
  }, testInfo) => {
    const acc = await ensureLoggedIn(page);
    const editedName = `test ${getDateSuffix()} edit`;

    annotateUat(testInfo, {
      module: 'Sửa Hồ Sơ (/profile)',
      action: `Kiểm tra trường cố định (ID, SĐT), test case lỗi (tên rỗng/khoảng trắng, ngày sinh <16t), đổi tên thành "${editedName}", đổi tuổi 16t (vẫn chặn) rồi >=18t (vào được game)`,
      expected: 'Chặn nhập sai và chặn hạ tuổi <16t; lưu thành công tên & ngày sinh mới; >=18t mở được iframe game',
      note: `Account: ${acc.username} | NewName: ${editedName}`,
    });

    await page.goto('/profile');
    await expect(page.getByText('Thông tin cá nhân').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('ID tài khoản').first()).toBeVisible();
    await expect(page.getByText('Số điện thoại').first()).toBeVisible();

    await page.getByRole('button', { name: /Chỉnh sửa/i }).first().click();

    const nameInput = page.locator('input[name="display_name"]');
    await expect(nameInput).toBeVisible({ timeout: 10_000 });
    // Chi co 1 input text la display_name; ID & SDT khong cho sua
    await expect(page.locator('form input')).toHaveCount(1);

    const saveBtn = page.getByRole('button', { name: 'Lưu thay đổi' });
    const dobBtn = page.locator('form button', { hasText: /\d{2}-\d{2}-\d{4}/ }).first();

    // Case sai 1: Ten rong
    await nameInput.fill('');
    await saveBtn.click();
    await expect(page.getByText(/Tên hiển thị phải có ít nhất 2 ký tự/i)).toBeVisible({ timeout: 5_000 });

    // Case sai 2: Ten toan khoang trang
    await nameInput.fill('   ');
    await saveBtn.click();
    await page.waitForTimeout(300);
    await expect(nameInput).toBeVisible();

    // Case dung 1: Doi ten + doi ngay sinh 16 tuoi (2010)
    await nameInput.fill(editedName);
    await pickDateInRadixCalendar(page, dobBtn, '2010', '15');
    await saveBtn.click();
    await expect(nameInput).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText(editedName).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/\d{2}-\d{2}-2010/).first()).toBeVisible({ timeout: 10_000 });
    createdAccount = { ...acc, displayName: editedName };

    // Tuoi 16 van bi chan khi vao game 18+
    await page.goto('/play/tam-quoc-phan-cong');
    await expect(page.getByText('Không thể tải game').first()).toBeVisible({ timeout: 15_000 });

    // Case dung 2: Doi ngay sinh len >= 18 tuoi (2000) -> vao duoc game
    await page.goto('/profile');
    await page.getByRole('button', { name: /Chỉnh sửa/i }).first().click();
    await expect(nameInput).toBeVisible({ timeout: 10_000 });
    await pickDateInRadixCalendar(page, dobBtn, '2000', '10');
    await saveBtn.click();
    await expect(nameInput).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText(/\d{2}-\d{2}-2000/).first()).toBeVisible({ timeout: 10_000 });

    await page.goto('/play/tam-quoc-phan-cong');
    await expect(page.locator('iframe').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Không thể tải game')).toHaveCount(0);

    // Case sai 3: Quay lai /profile, thu ha ngay sinh < 16t (2012) -> bi chan boi backend
    await page.goto('/profile');
    await page.getByRole('button', { name: /Chỉnh sửa/i }).first().click();
    await expect(nameInput).toBeVisible({ timeout: 10_000 });
    await pickDateInRadixCalendar(page, dobBtn, '2012', '15');
    await saveBtn.click();
    await expect(
      page.getByText(/Cập nhật thông tin thất bại|không đủ điều kiện/i).first(),
    ).toBeVisible({ timeout: 10_000 });
    await expect(nameInput).toBeVisible();
    await page.getByRole('button', { name: 'Hủy' }).first().click().catch(() => undefined);
  });

  test('TC-DELETE-01: Xóa tài khoản bằng OTP & kiểm tra đăng nhập lại báo đã xóa vĩnh viễn', async ({
    page,
  }, testInfo) => {
    const acc = await ensureLoggedIn(page);

    annotateUat(testInfo, {
      module: 'Xóa Tài Khoản',
      action: `Mở /profile, bấm Xóa tài khoản ${acc.username}, xác nhận OTP, kiểm tra tự đăng xuất và đăng nhập lại`,
      expected: 'Xóa tài khoản thành công, tự đăng xuất về trang chủ; đăng nhập lại báo "Tài khoản này đã bị xóa vĩnh viễn"',
      note: `Deleted Account: ${acc.username}`,
    });

    await page.goto('/profile');
    const delBtn = page.getByRole('button', { name: /Xóa tài khoản/i }).first();
    await expect(delBtn).toBeVisible({ timeout: 15_000 });
    await delBtn.click();

    const confirmDialog = page.locator('[role="dialog"][data-state="open"], [role="alertdialog"]').last();
    await expect(confirmDialog).toBeVisible({ timeout: 10_000 });
    await expect(confirmDialog).toContainText('Xóa tài khoản?');
    await confirmDialog.getByRole('button', { name: 'Tiếp tục' }).click();

    const otpInput = page.locator('[role="dialog"][data-state="open"] input').first();
    await expect(otpInput).toBeVisible({ timeout: 15_000 });

    await waitForSingleOtpInput(
      page,
      otpInput,
      async () =>
        (await page.locator('header').getByRole('button', { name: 'Đăng nhập' }).count()) > 0,
      'OTP XOA TAI KHOAN',
    );

    // Cho trang tu xoa, redirect ve trang chu & dang xuat
    await expect(page.locator('header').getByRole('button', { name: 'Đăng nhập' })).toBeVisible({
      timeout: 30_000,
    });

    // Thu dang nhap lai tai khoan da xoa -> bao loi da xoa vinh vien
    const [loginPopup] = await Promise.all([
      page.waitForEvent('popup', { timeout: 20_000 }),
      page.locator('header').getByRole('button', { name: 'Đăng nhập' }).click(),
    ]);

    await loginPopup.waitForLoadState('load');
    await expect(loginPopup.locator('#username')).toBeVisible({ timeout: 15_000 });
    await loginPopup.locator('#username').fill(acc.username);
    await loginPopup.locator('#password').fill(acc.password);
    await loginPopup.locator('#loginForm button, button[type="submit"]').first().click();

    await expect(loginPopup.getByText('Tài khoản này đã bị xóa vĩnh viễn')).toBeVisible({
      timeout: 15_000,
    });
    await loginPopup.close().catch(() => undefined);
  });
});
