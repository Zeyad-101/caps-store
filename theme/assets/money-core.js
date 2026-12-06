// Formats an amount in cents with the store's money format (window.theme.moneyFormat, e.g. "{{amount_no_decimals}} EGP"),
// matching the theme's Liquid price chain (amount without a trailing .00, then the currency code). Pure: the format can be passed in for tests.
const group = (n, dec, sep, dot) => {
  const [i, f] = (n / 100).toFixed(dec).split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, sep) + (f ? dot + f : '');
};

export function formatMoney(cents, format = globalThis.theme?.moneyFormat || '{{amount}}') {
  const n = Number(cents) || 0;
  return formatRaw(n, format).replace(/\.00(?!\d)/, '');
}

function formatRaw(n, format) {
  return format.replace(/\{\{\s*(\w+)\s*\}\}/, (_, k) => ({
    amount: group(n, 2, ',', '.'),
    amount_no_decimals: group(n, 0, ',', '.'),
    amount_with_comma_separator: group(n, 2, '.', ','),
    amount_no_decimals_with_comma_separator: group(n, 0, '.', ','),
    amount_with_apostrophe_separator: group(n, 2, "'", '.'),
    amount_with_space_separator: group(n, 2, ' ', ','),
    amount_with_period_and_space_separator: group(n, 2, ' ', '.'),
  })[k] ?? group(n, 2, ',', '.'));
}
