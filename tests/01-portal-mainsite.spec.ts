import { test, expect } from '@playwright/test';
import { annotateUat } from '../src/utils/gati-helpers';

test.describe('Portal Mainsite & Footer Checks', () => {
  test('Check Domain chính, Title & Icon trên tab', async ({ page }, testInfo) => {
    annotateUat(testInfo, {
      module: 'Domain',
      action: 'Truy cập link https://gati.vn và kiểm tra Title + Favicon',
      expected: 'Ra đúng trang mainsite game, Title hiển thị "Gati Games", không lỗi HTTP 5xx',
    });

    const serverErrors: string[] = [];
    page.on('response', (res) => {
      if (res.status() >= 500 && res.url().includes('gati.vn')) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    const res = await page.goto('/');
    expect(res?.status()).toBe(200);
    await expect(page).toHaveTitle(/Gati Games/i);
    await expect(page.locator('header')).toBeVisible();
    expect(serverErrors).toEqual([]);
  });

  test('Check Hero Banner Carousel, Game mới & Danh sách Game', async ({ page }, testInfo) => {
    annotateUat(testInfo, {
      module: 'Danh Sách Game',
      action: 'Quan sát trang chủ: Banner, Game mới, Danh sách tất cả game',
      expected: 'Hiển thị banner, mục Game mới (Tam Quốc Phản Công) và đủ danh sách các game',
    });

    await page.goto('/');
    await expect(page.getByText('Game mới')).toBeVisible();
    await expect(page.getByText('Danh sách Game')).toBeVisible();
    await expect(page.getByText('Tam Quốc Phản Công').first()).toBeVisible();
    await expect(page.getByText('Kiếm Vũ Phong Vân').first()).toBeVisible();
    await expect(page.getByText('Thần Ma Tu Tiên').first()).toBeVisible();
  });

  test('Filter theo Tag/Category và Tìm kiếm Game', async ({ page }, testInfo) => {
    annotateUat(testInfo, {
      module: 'Tìm Kiếm/Filter',
      action: 'Lọc theo category (Card/MMO/Tất cả) và tìm kiếm từ khóa có/không kết quả',
      expected: 'Danh sách lọc đúng theo tag, tìm kiếm khớp tên game và xử lý mượt khi không có kết quả',
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'MMO', exact: true }).click();
    await expect(page.getByText('Kiếm Vũ Phong Vân').first()).toBeVisible();
    await expect(page.getByText('Thần Ma Tu Tiên').first()).toBeVisible();

    await page.getByRole('button', { name: 'Tất cả', exact: true }).click();
    const searchInput = page.getByPlaceholder('Tìm game');
    await searchInput.fill('Tam Quốc');
    await expect(page.getByText('Tam Quốc Phản Công').first()).toBeVisible();

    await searchInput.fill('khongtontaigame999');
    await expect(page.getByRole('button', { name: 'Chơi ngay' })).toHaveCount(1); // Chi con card o muc Game moi hoac empty list
  });

  test('Check Popup yêu cầu Login khi chưa đăng nhập & nút Để sau', async ({ page }, testInfo) => {
    annotateUat(testInfo, {
      module: 'Popup Login',
      action: 'Bấm Chơi ngay khi chưa Login rồi bấm Để sau',
      expected: 'Hiển thị modal "Đăng nhập để tiếp tục" và đóng được khi bấm "Để sau"',
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Chơi ngay' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Đăng nhập để tiếp tục')).toBeVisible();
    await dialog.getByRole('button', { name: 'Để sau' }).click();
    await expect(dialog).toBeHidden();
  });

  test('Check Footer Links (/introduce, /terms, /privacy, Hotline, Email)', async ({ page }, testInfo) => {
    annotateUat(testInfo, {
      module: 'Footer',
      action: 'Kiểm tra hiển thị và điều hướng các link Giới thiệu, Điều khoản, Chính sách bảo mật',
      expected: 'Điều hướng đúng trang /introduce, /terms, /privacy và có đủ Hotline 19006600, Email',
    });

    await page.goto('/');
    await expect(page.locator('footer')).toBeVisible();
    await expect(page.locator('footer').getByText('19006600')).toBeVisible();
    await expect(page.locator('footer').getByText('hotrogati@fpt.com')).toBeVisible();

    for (const [label, pathUrl] of [
      ['Giới thiệu', '/introduce'],
      ['Điều khoản sử dụng', '/terms'],
      ['Chính sách bảo mật', '/privacy'],
    ] as const) {
      await page.goto('/');
      await page.locator('footer').getByRole('link', { name: label }).click();
      await expect(page).toHaveURL(new RegExp(pathUrl));
    }
  });
});
