import { BasePage } from './BasePage';

export class MessagesPage extends BasePage {
  readonly path = '/messages';

  readonly root = this.byTestId('messages-page');
  readonly items = this.byTestId('message-item');
  readonly unreadItems = this.page.locator('[data-testid="message-item"][data-unread="true"]');
  readonly markAllRead = this.byTestId('mark-all-read');
  readonly detailSubject = this.byTestId('detail-subject');
  readonly detailEmpty = this.byTestId('detail-empty');
}
