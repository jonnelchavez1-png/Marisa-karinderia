// Money is always whole centavos (integers). 6000 = P60.00. Never use floating pesos for maths.

// "12.5" -> 1250. Returns null when the text is not a valid amount.
export function toCentavos(text) {
  const s = String(text ?? '').trim();
  if (!/^\d{1,9}(\.\d{0,2})?$/.test(s)) return null;
  const [whole, part = ''] = s.split('.');
  return parseInt(whole, 10) * 100 + parseInt((part + '00').slice(0, 2), 10);
}

// 1250 -> "12.50" (for CSV files: plain number, no symbol, no commas)
export function plain(centavos) {
  const n = Math.round(centavos);
  return `${Math.floor(n / 100)}.${String(n % 100).padStart(2, '0')}`;
}

// 1250 -> "₱12.50", 6000 -> "₱60", 100000 -> "₱1,000"
export function fmt(centavos) {
  const n = Math.round(centavos);
  if (n < 0) return '−' + fmt(-n); // a loss reads "−₱667.50", not "₱-667.50"
  const pesos = Math.floor(n / 100).toLocaleString('en-PH');
  const rest = n % 100;
  return '₱' + pesos + (rest ? '.' + String(rest).padStart(2, '0') : '');
}

// What a person types in an amount box: "1,250.50", "₱60", " 45 " -> centavos. null when it is not a valid amount.
export function parseMoney(text) {
  return toCentavos(String(text ?? '').replace(/[₱,\s]/g, ''));
}
