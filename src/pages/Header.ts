import type { Page } from '@playwright/test';

export class Header {
  readonly root;
  readonly userName;
  readonly logoutButton;
  readonly unreadBadge;
  readonly nav;

  constructor(private readonly page: Page) {
    this.root = page.getByTestId('app-header');
    this.userName = page.getByTestId('user-name');
    this.logoutButton = page.getByTestId('logout-button');
    this.unreadBadge = page.getByTestId('messages-unread-badge');
    this.nav = {
      overview: page.getByTestId('nav-overview'),
      cards: page.getByTestId('nav-cards'),
      messages: page.getByTestId('nav-messages'),
      newPayment: page.getByTestId('nav-new-payment'),
    };
  }

  async logout() {
    await this.logoutButton.click();
    await this.page.waitForURL('**/login');
  }
}
