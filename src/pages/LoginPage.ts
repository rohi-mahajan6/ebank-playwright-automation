import { BasePage } from './BasePage';
import type { BankUser } from '../data/users';

export class LoginPage extends BasePage {
  readonly path = '/login';

  readonly form = this.byTestId('login-form');
  readonly username = this.byTestId('login-username');
  readonly password = this.byTestId('login-password');
  readonly submit = this.byTestId('login-submit');
  readonly error = this.byTestId('login-error');

  async fill(username: string, password: string) {
    await this.username.fill(username);
    await this.password.fill(password);
  }

  async attempt(username: string, password: string) {
    await this.fill(username, password);
    await this.submit.click();
  }

  async loginAs(user: Pick<BankUser, 'username' | 'password'>) {
    await this.goto();
    await this.attempt(user.username, user.password);
    await this.page.waitForURL('**/overview');
  }
}
