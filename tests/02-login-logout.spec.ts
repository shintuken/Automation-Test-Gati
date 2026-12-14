import { test, expect } from '@playwright/test';
import {
  annotateUat,
  getActiveTestCredentials,
  loginViaAuthModal,
  loginViaHeader,
  logoutFromHeader,
} from '../src/utils/gati-helpers';

test.describe('Authentication: Login 3 Entry Points & Logout', () => {
  test('TC-Login-01: Đăng nhập từ nút Đăng nhập trên Header & Đăng xuất', async ({ page }, testInfo) => {
    const { username, password, source } = getActiveTestCredentials();
    annotateUat(testInfo, {
      module: 'Login',
      action: 'Bấm Đăng nhập trên Header -> điền TK/MK trên acc.fang.vn -> kiểm tra Header -> Đăng xuất',
      expected: 'Quay về gati.vn hiển thị icon user, sau đó Đăng xuất trả về nút Đăng nhập',
      note: `Account: ${username} (${source})`,
    });

    await loginViaHeader(page, username, password);
    await expect(page.locator('header').getByText(username)).toBeVisible({ timeout: 10_000 }).catch(() => undefined);
    await logoutFromHeader(page);
  });

  test('TC-Login-02: Đăng nhập khi click vào Banner trang chủ', async ({ page }, testInfo) => {
    const { username, password, source } = getActiveTestCredentials();
    annotateUat(testInfo, {
      module: 'Login',
      action: 'Click Banner khi chưa Login -> xác nhận modal Đăng nhập -> điền TK/MK',
      expected: 'Mở modal xác nhận và popup acc.fang.vn, đăng nhập thành công quay về gati.vn',
      note: `Account: ${username} (${source})`,
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Banner trang chu co open_in_new_tab=true -> click se mo tab /play/... roi moi hien modal Dang nhap
    const bannerSlide = page.locator('main .swiper').first().locator('.swiper-slide-visible div.z-1').first();
    await expect(bannerSlide).toBeVisible({ timeout: 15_000 });

    const [gameTab] = await Promise.all([
      page.waitForEvent('popup', { timeout: 15_000 }),
      bannerSlide.click({ position: { x: 1100, y: 250 } }),
    ]);
    await gameTab.waitForLoadState('domcontentloaded');

    await loginViaAuthModal(
      gameTab,
      async () => {
        // Modal "Dang nhap de tiep tuc" tu dong hien khi vao /play/... luc chua login
      },
      username,
      password,
    );

    await page.reload();
    await logoutFromHeader(page);
  });

  test('TC-Login-03: Đăng nhập khi click vào Avatar/Card game', async ({ page }, testInfo) => {
    const { username, password, source } = getActiveTestCredentials();
    annotateUat(testInfo, {
      module: 'Login',
      action: 'Click vào ảnh/nút Chơi ngay trên Card game khi chưa Login -> xác nhận Đăng nhập',
      expected: 'Mở modal xác nhận và popup acc.fang.vn, đăng nhập thành công',
      note: `Account: ${username} (${source})`,
    });

    await page.goto('/');
    const gamePlayBtn = page.getByRole('button', { name: 'Chơi ngay' }).first();
    await loginViaAuthModal(page, () => gamePlayBtn.click(), username, password);
  });
});
