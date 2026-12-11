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

/**
 * Prices keep up to 5 decimals (forex quotes have 5) but drop trailing zeros past 2: 187.2 → "187.20",
 * 1.07512 → "1.07512". Prices under a cent keep 4 significant digits: 0.00001234 → "0.00001234".
 */
export function formatPrice(n: number): string {
  const a = Math.abs(n);
  const decimals = a > 0 && a < 0.01 ? Math.min(12, 3 - Math.floor(Math.log10(a))) : 5;
  const fixed = n.toFixed(decimals).replace(/(\.\d\d\d*?)0+$/, '$1');
  const [int, dec] = fixed.split('.');
  return `${grouped.format(Number(int))}.${dec}`;
}

/** A number as someone would type it, never in exponent form, which parseNumber can't read: 1.2e-7 → "0.00000012". */
export function plainNumber(n: number): string {
  const s = String(n);
  return /e/i.test(s) && Math.abs(n) < 1 ? n.toFixed(20).replace(/\.?0+$/, '') : s;
}

export function formatQty(n: number): string {
  return quantity.format(n);
}

export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

/** The decimal mark of the phone's or browser's language: "," in much of Europe, "." elsewhere. */
const localeDecimal = (() => {
  try {
    return new Intl.NumberFormat().formatToParts(1.5).find((part) => part.type === 'decimal')?.value ?? '.';
  } catch {
    return '.';
  }
})();

/**
 * Parses a number someone typed: "1,234.5", "1.234,5", "1,000" (a thousand), "1234,5", "0,5", "−3"
 * or "+2". Returns NaN when empty or not a number.
 */
export function parseNumber(input: string, decimalMark = localeDecimal): number {
  let s = input
    .trim()
    .replace(/[\s\u00a0\u202f']/g, '')
    .replace(/^\+/, '')
    .replace(/^[\u2212\u2013]/, '-');
  if (s === '') return NaN;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    // Both: whichever comes last marks the decimals ("1,234.5" or "1.234,5").
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    // Commas in groups of three are thousands ("1,000", "12,500,000"), unless the language writes
    // decimals with a comma and there's only one ("1,000" is 1 in German). Otherwise a comma marks
    // the decimals ("1234,5", "0,500").
    const thousands = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(s) && (decimalMark !== ',' || s.indexOf(',') !== lastComma);
    s = thousands ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (/^-?[1-9]\d{0,2}(\.\d{3}){2,}$/.test(s)) {
    // Several dots in groups of three are thousands ("1.234.567"); a single dot is always decimals.
    s = s.replace(/\./g, '');
  }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  return Number(s);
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
