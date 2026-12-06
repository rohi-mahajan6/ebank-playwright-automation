// Demo accounts are hardcoded in the app (src/lib/users.js), so they're
// hardcoded here too. These are not secrets.
export interface BankUser {
  username: string;
  password: string;
  displayName: string;
  phone: string;
  iban: string;
}

export const users = {
  demo: {
    username: 'demo',
    password: 'demo123',
    displayName: 'Demo User',
    phone: '+372 5555 0101',
    iban: 'EE38 2200 2210 2014 5685',
  },
  alice: {
    username: 'alice',
    password: 'alice123',
    displayName: 'Alice Anderson',
    phone: '+372 5555 0202',
    iban: 'EE12 1010 0220 2017 7733',
  },
  bob: {
    username: 'bob',
    password: 'bob123',
    displayName: 'Bob Brown',
    phone: '+372 5555 0303',
    iban: 'EE74 2200 2210 0123 4567',
  },
} satisfies Record<string, BankUser>;

export type UserKey = keyof typeof users;

// Every fresh account is seeded with the same 15 transactions.
export const SEEDED_TX_COUNT = 15;
export const SEEDED_NET_TOTAL = 2660.77;
export const SEEDED_DEBIT_BALANCE = 3284.12;
