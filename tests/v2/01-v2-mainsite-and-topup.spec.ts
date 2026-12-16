import { test, expect } from '@playwright/test';
import { V2_BASE_URL, V2_ROUTES, V2_TEXT } from '../../src/config/v2-config';
import { HomePageV2 } from '../../src/pages/v2/home.page';
import { GamesPageV2 } from '../../src/pages/v2/games.page';
import { TopupPageV2 } from '../../src/pages/v2/topup.page';
import { annotateUat } from '../../src/utils/gati-helpers';

test.use({
  baseURL: V2_BASE_URL,
  viewport: { width: 1440, height: 900 },
});

test.describe('Gati 2.0 Smoke Suite (Mainsite, /games, Login Gate, /top-up, Footer)', () => {
  test('V2-01: Trang chủ Gati 2.0 — đóng Promo Modal, Header, Hero & Danh sách Game', async ({
    page,
  }, testInfo) => {
    annotateUat(testInfo, {
      module: 'V2 - Mainsite',
      action: `Truy cập Gati 2.0 (${V2_BASE_URL}), đóng Promo Modal nếu có, kiểm tra Title, Header (Trang chủ, Games, Nạp Game, Tin tức, Đăng nhập), Hero & Danh sách Game`,
      expected: 'Hiển thị đúng Title Gati, đóng được Promo Modal, đủ menu desktop & danh sách game trang chủ',
    });

    const home = new HomePageV2(page);
    await home.goto();

    await expect(page).toHaveTitle(V2_TEXT.titlePattern);
    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'Trang chủ' }).first()).toBeVisible();
    await expect(header.getByRole('link', { name: 'Games' }).first()).toBeVisible();
    await expect(header.getByRole('link', { name: 'Nạp Game' }).first()).toBeVisible();
    await expect(header.getByRole('link', { name: 'Tin tức' }).first()).toBeVisible();
    await expect(header.getByRole('button', { name: 'Đăng nhập' }).first()).toBeVisible();

    await expect(page.getByRole('heading', { name: 'Danh sách Game' })).toBeVisible();
    await expect(page.getByText('Bộ Lạc 3Q').first()).toBeVisible();
  });

  test('V2-02: Trang /games — Filter thể loại & Tìm kiếm game', async ({ page }, testInfo) => {
    annotateUat(testInfo, {
      module: 'V2 - Games Catalog',
      action: 'Mở /games, kiểm tra tab thể loại (MMO, Tất cả) và ô Tìm kiếm (Minecraft / từ khóa không tồn tại)',
      expected: 'Lọc đúng theo category tab và tìm kiếm khớp tên game',
    });

    const games = new GamesPageV2(page);
    await games.goto();

    await expect(page.getByRole('heading', { name: 'Danh sách Game' })).toBeVisible();

    await games.filterByCategory('Tất cả');
    await games.search('Minecraft');
    await expect(page.getByText('Minecraft').first()).toBeVisible({ timeout: 10_000 });

    await games.search('khongtontaigame999xyz');
    await expect(page.getByText('Minecraft')).toHaveCount(0);

    await games.search('');
    await games.filterByCategory('MMO');
    await expect(page.getByRole('tab', { name: 'MMO', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('V2-03: Chơi game khi chưa đăng nhập — kiểm tra màn chặn Login Gate', async ({
    page,
  }, testInfo) => {
    annotateUat(testInfo, {
      module: 'V2 - Login Gate',
      action: 'Mở trực tiếp /games/thu-cung-phieu-luu khi chưa đăng nhập',
      expected: 'Hiển thị màn chặn toàn trang "Đăng nhập để chơi trò chơi này." kèm nút Đăng nhập',
    });

    const home = new HomePageV2(page);
    await page.goto(`${V2_ROUTES.games}/thu-cung-phieu-luu`);
    await page.waitForLoadState('domcontentloaded');
    await home.dismissPromoModalIfVisible(2_000);

    await expect(page.getByText(V2_TEXT.loginGate).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Đăng nhập' }).first()).toBeVisible();
  });

  test('V2-04: Trang Nạp (/top-up) & Footer (/gioi-thieu, /dieu-khoan-su-dung, /chinh-sach-bao-mat)', async ({
    page,
  }, testInfo) => {
    annotateUat(testInfo, {
      module: 'V2 - Top-up & Footer',
      action: 'Mở /top-up kiểm tra danh sách game nạp; kiểm tra Hotline, Email và điều hướng các link Footer',
      expected: 'Trang /top-up hiển thị danh sách game nạp; Footer đủ Hotline 19006600, Email và mở đúng /gioi-thieu, /dieu-khoan-su-dung, /chinh-sach-bao-mat',
    });

    const topup = new TopupPageV2(page);
    await topup.goto();
    await expect(page).toHaveURL(/\/top-up/);
    await expect(page.getByRole('heading', { name: 'Danh sách Game' })).toBeVisible();
    await expect(page.getByText(/Thần Ma Tu Tiên/i).first()).toBeVisible();

    const footer = page.getByRole('contentinfo');
    await expect(footer.getByText(V2_TEXT.hotline).first()).toBeVisible();
    await expect(footer.getByText(V2_TEXT.email).first()).toBeVisible();

    for (const [label, expectedRegex] of [
      ['Giới thiệu', /\/gioi-thieu/],
      ['Điều khoản sử dụng', /\/dieu-khoan-su-dung/],
      ['Chính sách bảo mật', /\/chinh-sach-bao-mat/],
    ] as const) {
      const link = footer.getByRole('link', { name: label }).first();
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', expectedRegex);
    }

    await page.goto(V2_ROUTES.introduce);
    await expect(page).toHaveURL(/\/(gioi-thieu|about)/);
    await page.goto(V2_ROUTES.terms);
    await expect(page).toHaveURL(/\/(dieu-khoan-su-dung|terms-of-service)/);
    await page.goto(V2_ROUTES.privacy);
    await expect(page).toHaveURL(/\/(chinh-sach-bao-mat|privacy-policy)/);
  });
});
