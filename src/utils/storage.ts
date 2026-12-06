import type { Page } from '@playwright/test';

// The app has no backend. sessionStorage holds the login, localStorage holds
// per-user data under ebank.<username>.<kind>. Reading these is the closest
// thing we have to checking "the database".

export interface StoredTransaction {
  id: string;
  date: string;
  payee: string;
  amount: number;
  category?: string;
  description?: string;
  reference?: string;
  iban?: string;
}

export interface StoredCard {
  id: string;
  type: string;
  status: string;
  balance: number;
}

export async function readLocal<T>(page: Page, key: string): Promise<T | null> {
  return page.evaluate((k) => {
    const raw = localStorage.getItem(k);
    return raw == null ? null : JSON.parse(raw);
  }, key);
}

export async function readSession<T>(page: Page, key: string): Promise<T | null> {
  return page.evaluate((k) => {
    const raw = sessionStorage.getItem(k);
    return raw == null ? null : JSON.parse(raw);
  }, key);
}

export const storedTransactions = (page: Page, username: string) =>
  readLocal<StoredTransaction[]>(page, `ebank.${username}.transactions`);

export const storedCards = (page: Page, username: string) =>
  readLocal<StoredCard[]>(page, `ebank.${username}.cards`);

export async function storedDebitBalance(page: Page, username: string): Promise<number> {
  const cards = (await storedCards(page, username)) ?? [];
  const debit = cards.find((c) => c.type === 'Debit' && c.status === 'Active');
  return debit?.balance ?? 0;
}

// Runs before any app script on every navigation in this context.
export async function seedLocalStorage(page: Page, entries: Record<string, string>) {
  await page.addInitScript((data) => {
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  }, entries);
}
