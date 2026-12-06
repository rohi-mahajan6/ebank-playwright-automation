// The app formats with Intl 'en-EE' / EUR, e.g. "€1,234.50" or "-€42.18".
// Parse it back rather than hardcoding the exact string, so a locale tweak in
// the app doesn't break every assertion.
export function parseEuro(text: string): number {
  const cleaned = text.replace(/[^\d.,\-−]/g, '').replace('−', '-').replace(/,/g, '');
  const value = Number(cleaned);
  if (Number.isNaN(value)) throw new Error(`Could not parse money value from "${text}"`);
  return value;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
