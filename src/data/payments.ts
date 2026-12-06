export interface PaymentInput {
  recipientName: string;
  recipientIban: string;
  amount: string;
  description?: string;
  reference?: string;
}

export const validIban = 'EE47 1000 0010 2014 5685';

export function aPayment(overrides: Partial<PaymentInput> = {}): PaymentInput {
  return {
    recipientName: 'Kristjan Tamm',
    recipientIban: validIban,
    amount: '25.50',
    description: 'Lunch money',
    reference: 'REF-001',
    ...overrides,
  };
}

// Strings that have bitten us on other projects. None of them should ever be
// interpreted by the app, only displayed.
export const hostileStrings = {
  scriptTag: '<script>window.__xss = 1</script>',
  imgOnError: '<img src=x onerror="window.__xss=1">',
  sqlInjection: "' OR '1'='1' --",
  unicode: 'Žanna Õunapuu 😀',
};
