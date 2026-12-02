const MINUS = '−';

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// Built once: toLocaleString with a locale builds a new formatter on every call.
const grouped = new Intl.NumberFormat('en-US');
const quantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 });

/** Rounds to cents and removes negative zero. */
export function cents(n: number): number {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

/** "+$1,234.56", "−$80.00", "$0.00" */
export function formatPnl(n: number): string {
  const v = cents(n);
  if (v === 0) return money.format(0);
  return (v > 0 ? '+' : MINUS) + money.format(Math.abs(v));
}

/** "$1,234.56" without a sign, or with a minus when negative. */
export function formatMoney(n: number): string {
  const v = cents(n);
  return (v < 0 ? MINUS : '') + money.format(Math.abs(v));
}

/** Short form for tight spaces like calendar cells: "+1.2k", "−340". */
export function formatCompactPnl(n: number): string {
  const v = cents(n);
  if (v === 0) return '0';
  const sign = v > 0 ? '+' : MINUS;
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`;
  if (a >= 10_000) return `${sign}${Math.round(a / 1000)}k`;
  if (a >= 1000) return `${sign}${(a / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${sign}${Math.round(a)}`;
}

/** Prices keep up to 4 decimals but drop trailing zeros past 2: 187.2 → "187.20", 0.1234 → "0.1234". */
export function formatPrice(n: number): string {
  const fixed = n.toFixed(4).replace(/(\.\d\d\d*?)0+$/, '$1');
  const [int, dec] = fixed.split('.');
  return `${grouped.format(Number(int))}.${dec}`;
}

export function formatQty(n: number): string {
  return quantity.format(n);
}

export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

/** Parses user input like "1,234.5" or "1234,5"; returns NaN when empty or invalid. */
export function parseNumber(input: string): number {
  const s = input.trim().replace(/\s/g, '');
  if (s === '') return NaN;
  // Treat a lone comma as a decimal separator, otherwise commas are thousands separators.
  const normalized = s.includes('.') ? s.replace(/,/g, '') : s.replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(normalized)) return NaN;
  return Number(normalized);
}

export function signTone(n: number): 'gain' | 'loss' | 'flat' {
  const v = cents(n);
  return v > 0 ? 'gain' : v < 0 ? 'loss' : 'flat';
}

/** "+2.1R", "−0.8R", "0R" */
export function formatR(r: number): string {
  const v = Math.round(r * 10) / 10;
  if (v === 0) return '0R';
  return `${v > 0 ? '+' : MINUS}${Math.abs(v).toFixed(1)}R`;
}
