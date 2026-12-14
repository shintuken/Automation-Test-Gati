import { test, expect } from '@playwright/test';
import { annotateUat, getActiveTestCredentials, loginViaHeader } from '../src/utils/gati-helpers';

const GAMES_ON_TOPUP = [
  { name: 'Tam Quốc Phản Công', expectedIframeHost: 'shop.vnggames.com' },
  { name: 'Kiếm Vũ Phong Vân', expectedIframeHost: 'shop.vnggames.com' },
  { name: 'Thần Ma Tu Tiên', expectedIframeHost: 'shop.vnggames.com' },
];

test.describe('Check Trang Nạp (/topup)', () => {
  test('Mở trang Nạp game từ Header và kiểm tra danh sách game nạp', async ({ page }, testInfo) => {
    annotateUat(testInfo, {
      module: 'Nạp Game',
      action: 'Click menu Nạp game trên Header, kiểm tra hiển thị đủ 3 game',
      expected: 'Điều hướng sang /topup và hiển thị đủ Tam Quốc Phản Công, Kiếm Vũ Phong Vân, Thần Ma Tu Tiên',
    });

    await page.goto('/');
    await page.locator('header').getByRole('link', { name: 'Nạp game' }).click();
    await expect(page).toHaveURL(/\/topup/);

    for (const g of GAMES_ON_TOPUP) {
      await expect(page.getByText(g.name).first()).toBeVisible();
    }
  });

  test('Mở từng khung nạp của 3 game sau khi đăng nhập và đóng modal nạp', async ({ page }, testInfo) => {
    const { username, password, source } = getActiveTestCredentials();
    annotateUat(testInfo, {
      module: 'Nạp Game Detail',
      action: 'Đăng nhập -> vào /topup -> mở lần lượt popup nạp 3 game và kiểm tra iframe',
      expected: 'Cả 3 game đều mở đúng dialog nạp chứa iframe hợp lệ và đóng được modal',
      note: `Account: ${username} (${source})`,
    });

    await loginViaHeader(page, username, password);
    await page.locator('header').getByRole('link', { name: 'Nạp game' }).click();
    await expect(page).toHaveURL(/\/topup/);

    for (const game of GAMES_ON_TOPUP) {
      const btn = page.getByRole('button', { name: new RegExp(game.name, 'i') }).first();
      await btn.click();

      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog.getByText(new RegExp(game.name, 'i')).first()).toBeVisible();

      const iframe = dialog.locator('iframe');
      await expect(iframe).toBeVisible({ timeout: 10_000 });
      const src = await iframe.getAttribute('src');
      expect(src || '').toContain(game.expectedIframeHost);

      const closeBtn = dialog.getByRole('button', { name: /Đóng/i }).first();
      await closeBtn.click();
      await expect(dialog).toBeHidden({ timeout: 10_000 });
    }
  });
});
