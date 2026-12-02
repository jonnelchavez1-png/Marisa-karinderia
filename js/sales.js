// Pure helpers about sales, customers and utang (unpaid balances). No database, no screen: easy to test.
import { fmt } from './money.js';

export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
export const customerKey = (name) => cleanName(name).toLowerCase(); // "Aling  Nena" and "aling nena" are the same customer

// Keeps digits and a leading +. Returns '' when there is nothing usable (fewer than 5 digits).
export function cleanPhone(s) {
  const t = String(s ?? '').trim();
  const digits = t.replace(/\D/g, '');
  if (digits.length < 5) return '';
  return (t.startsWith('+') ? '+' : '') + digits.slice(0, 15);
}

// paid | partial | unpaid | cancelled
export function saleState(s) {
  if (s.status === 'cancelled') return 'cancelled';
  if (s.balanceC <= 0) return 'paid';
  return s.paidC > 0 ? 'partial' : 'unpaid';
}
// ---- foods: categories and stock ----
export const FOOD_CATS = ['ulam', 'gulay', 'kanin', 'inumin', 'paninda', 'iba'];
export const LOW_STOCK = 5; // at this many portions or fewer the screen says "Paubos na"
export function guessCat(name) {
  const n = String(name || '').toLowerCase();
  if (/kanin|sinangag|rice/.test(n)) return 'kanin';
  if (/softdrink|tubig|water|juice|kape \(|iced|coke|royal|sprite|inumin/.test(n)) return 'inumin';
  if (/mantika|toyo|suka|ketchup|patis|asin|asukal|noodles|sachet|itlog|\(tingi\)|\(bote\)|\(1 litro\)/.test(n)) return 'paninda';
  return 'ulam';
}
// ok | low | out  (a food that is not counted is "ok" unless marked Ubos na)
export function foodState(m) {
  if (m.soldOut || m.stock === 0) return 'out';
  if (m.stock != null && m.stock <= LOW_STOCK) return 'low';
  return 'ok';
}

// ---- expenses ----
export const EXPENSE_CATS = ['ingredients', 'grocery', 'gas', 'transport', 'packaging', 'utilities', 'other'];
// Sangkap and Grocery are already inside the food cost (puhunan), so they are not taken off again for net earnings.
export const IN_FOOD_COST = ['ingredients', 'grocery'];

// ---- refunds (same rules as AnyJuanPOS) ----
// returnedQty: how many of an item were already returned on this sale.
export function returnedQty(sale, id) {
  let n = 0;
  for (const r of sale.returns || []) for (const i of r.items) if (i.id === id) n += i.qty;
  return n;
}

// What a refund is worth BEFORE saving it (the screen shows this, db.js saves exactly the same numbers).
//  1. The value of the returned items first reduces what the customer still owes.
//  2. Only money paid beyond what they now owe is handed back as cash.
// picks: [{ id, qty }]  ->  { lines, valueC, costC (null if any cost is unknown), refundC, debtCutC, owedAfterC }
export function planReturn(sale, picks) {
  if (!picks || !picks.length) throw new Error('EMPTY');
  const seen = new Set();
  const lines = [];
  let valueC = 0; let costC = 0; let costKnown = true;
  for (const p of picks) {
    if (seen.has(p.id)) throw new Error('BAD_QTY');
    seen.add(p.id);
    const item = sale.items.find((i) => i.id === p.id);
    if (!item) throw new Error('NOT_IN_SALE');
    if (!Number.isInteger(p.qty) || p.qty <= 0) throw new Error('BAD_QTY');
    if (p.qty > item.qty - returnedQty(sale, p.id)) throw new Error('TOO_MANY');
    lines.push({ id: item.id, name: item.name, priceC: item.priceC, costC: item.costC ?? null, qty: p.qty });
    valueC += item.priceC * p.qty;
    if (item.costC == null) costKnown = false; else costC += item.costC * p.qty;
  }
  const returnedBefore = sale.returnedC || 0;
  const net = sale.totalC - returnedBefore - valueC;   // what the sale is worth after this refund
  const owedBefore = Math.max(0, sale.totalC - returnedBefore - sale.paidC);
  const owed = net - sale.paidC;                       // negative = they paid more than the sale is now worth
  const refundC = Math.max(-owed, 0);
  const owedAfterC = Math.max(owed, 0);
  return { lines, valueC, costC: costKnown ? costC : null, refundC, owedAfterC, debtCutC: Math.max(0, owedBefore - owedAfterC) };
}

const ymdToDate = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d, 12); };

// Whole days between a "YYYY-MM-DD" date and today (never negative).
export function daysOld(ymd, todayYmd) {
  if (!ymd) return 0;
  return Math.max(0, Math.round((ymdToDate(todayYmd) - ymdToDate(ymd)) / 86400000));
}

// Group unpaid sales by customer. customers = rows from the customers store (for phone numbers).
// Returns { groups, total, count }. Biggest balance first.
export function groupUnpaid(sales, customers = []) {
  const phones = new Map(customers.map((c) => [c.ckey, c.phone || '']));
  const map = new Map();
  let total = 0; let count = 0;
  for (const s of sales) {
    if (s.status !== 'ok' || s.balanceC <= 0 || !s.ckey) continue;
    let g = map.get(s.ckey);
    if (!g) { g = { ckey: s.ckey, name: s.customer, phone: phones.get(s.ckey) || '', total: 0, count: 0, oldest: s.date, sales: [] }; map.set(s.ckey, g); }
    g.total += s.balanceC; g.count += 1; total += s.balanceC; count += 1;
    if (s.date < g.oldest) g.oldest = s.date;
    g.sales.push(s);
  }
  const groups = [...map.values()];
  for (const g of groups) { g.sales.sort((a, b) => a.no - b.no); g.name = g.sales[g.sales.length - 1].customer; } // newest spelling of the name
  groups.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return { groups, total, count };
}

export function sortGroups(groups, how) {
  const list = [...groups];
  if (how === 'oldest') list.sort((a, b) => (a.oldest < b.oldest ? -1 : a.oldest > b.oldest ? 1 : b.total - a.total));
  else if (how === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  else list.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return list;
}

// A friendly message the owner can edit, copy or send. lang: 'en' | 'tl'
export function reminderText({ lang = 'en', name = '', owedC = 0, shop = 'MARISA Karinderia' }) {
  const who = cleanName(name);
  const amount = fmt(owedC);
  if (lang === 'tl') {
    return `Magandang araw po${who ? ', ' + who : ''}! Paalala lang po mula sa ${shop}: may natitira pa po kayong balanse na ${amount}. Pakibayaran po kapag may pagkakataon na. Maraming salamat po!`;
  }
  return `Hi${who ? ' ' + who : ''}, this is a friendly reminder from ${shop}: you have an unpaid balance of ${amount}. Please let us know when you can settle it. Thank you!`;
}
