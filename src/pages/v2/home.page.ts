import { expect, Page } from '@playwright/test';
import { V2_ROUTES } from '../../config/v2-config';

export class HomePageV2 {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto(V2_ROUTES.home);
    await this.page.waitForLoadState('domcontentloaded');
    await this.dismissPromoModalIfVisible();
  }

  /**
   * Dong Promo Modal trang chu neu popup hien tre sau khi load trang
   */
  async dismissPromoModalIfVisible(timeoutMs = 4_000): Promise<void> {
    const dialog = this.page.locator('[role="dialog"]').first();
    const appeared = await dialog
      .waitFor({ state: 'visible', timeout: timeoutMs })
      .then(() => true)
      .catch(() => false);

    if (!appeared) return;

    const closeBtn = dialog.getByRole('button', { name: /Đóng|Close/i }).first();
    if ((await closeBtn.count()) > 0) {
      await closeBtn.click();
      await expect(dialog).toBeHidden({ timeout: 5_000 }).catch(() => undefined);
    }
  }
}
