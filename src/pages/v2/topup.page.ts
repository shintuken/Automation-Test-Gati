import { Page } from '@playwright/test';
import { V2_ROUTES } from '../../config/v2-config';
import { HomePageV2 } from './home.page';

export class TopupPageV2 {
  private readonly home: HomePageV2;

  constructor(private readonly page: Page) {
    this.home = new HomePageV2(page);
  }

  async goto(): Promise<void> {
    await this.page.goto(V2_ROUTES.topup);
    await this.page.waitForLoadState('domcontentloaded');
    await this.home.dismissPromoModalIfVisible();
  }
}
