import { expect, Page } from '@playwright/test';
import { V2_ROUTES } from '../../config/v2-config';
import { HomePageV2 } from './home.page';

export class GamesPageV2 {
  private readonly home: HomePageV2;

  constructor(private readonly page: Page) {
    this.home = new HomePageV2(page);
  }

  async goto(): Promise<void> {
    await this.page.goto(V2_ROUTES.games);
    await this.page.waitForLoadState('domcontentloaded');
    await this.home.dismissPromoModalIfVisible();
  }

  async filterByCategory(tabName: string): Promise<void> {
    const tab = this.page.getByRole('tab', { name: tabName, exact: true }).first();
    await expect(tab).toBeVisible({ timeout: 10_000 });
    await tab.click();
    await this.page.waitForTimeout(350);
  }

  async search(keyword: string): Promise<void> {
    const searchBox = this.page.getByRole('searchbox', { name: /Tìm kiếm/i }).first();
    await expect(searchBox).toBeVisible({ timeout: 10_000 });
    await searchBox.fill(keyword);
    await this.page.waitForTimeout(500);
  }
}
