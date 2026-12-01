// The numbers on the Buod screen. Pure maths on saved data (no database, no screen), so it is easy to test.
// All money is whole centavos.
//
//  Benta              = full value of the sales in the period − value of items returned in the period (void sales are left out)
//  Natanggap na Pera  = money paid at the sale + utang payments received − money handed back (refunds and voids)
//  Tinatayang Tubo    = Benta − puhunan (estimated cost) of the food sold
//  Netong Kita        = Tubo − gastos, EXCEPT Sangkap and Grocery (already inside the puhunan)
//  A food with no puhunan is never treated as 0: the profit is "hindi kumpleto" instead.
import { IN_FOOD_COST } from './sales.js';

// sales: sales dated in the period (any status)   refunds: refund events dated in the period
// payments: utang payments received in the period  expenses: expenses dated in the period
// menu: current menu (to tell whether ANY puhunan is set)   owedNowC: everything still owed (all time)
export function computeStats({ sales = [], refunds = [], payments = [], expenses = [], menu = [], owedNowC = 0 }) {
  const live = sales.filter((s) => s.status === 'ok');
  const returns = refunds.filter((r) => r.kind === 'return');

  const foods = new Map(); // id -> { id, name, qty, salesC, costC, unknownCostQty }
  const food = (id, name) => {
    if (!foods.has(id)) foods.set(id, { id, name, qty: 0, salesC: 0, costC: 0, unknownCostQty: 0 });
    return foods.get(id);
  };
  let soldC = 0; let costC = 0; let items = 0;

  for (const s of live) {
    soldC += s.totalC;
    for (const i of s.items) {
      const f = food(i.id, i.name);
      f.qty += i.qty; f.salesC += i.priceC * i.qty; items += i.qty;
      if (i.costC == null) f.unknownCostQty += i.qty;
      else { f.costC += i.costC * i.qty; costC += i.costC * i.qty; }
    }
  }
  let returnedC = 0;
  for (const r of returns) {
    returnedC += r.valueC;
    for (const i of r.items) {
      const f = food(i.id, i.name);
      f.qty -= i.qty; f.salesC -= i.priceC * i.qty; items -= i.qty;
      if (i.costC == null) f.unknownCostQty = Math.max(0, f.unknownCostQty - i.qty);
      else { f.costC -= i.costC * i.qty; costC -= i.costC * i.qty; }
    }
  }
  const salesC = soldC - returnedC;
  const missing = new Set([...foods.values()].filter((f) => f.qty > 0 && f.unknownCostQty > 0).map((f) => f.name));

  const paidAtSale = sales.reduce((n, s) => n + (s.payC0 || 0), 0);
  const received = payments.reduce((n, p) => n + p.amountC, 0);
  const handedBack = refunds.reduce((n, r) => n + (r.refundC || 0), 0);
  const cashC = paidAtSale + received - handedBack;
  // Refunds are allocated back to the original tender. getRefunds() supplies this
  // for old records too by looking up the original sale's payment method.
  const saleMethods = new Map(sales.map((s) => [s.no, s.method]));
  const qrRefunds = refunds.reduce((n, r) => n + ((r.method ?? saleMethods.get(r.saleNo)) === 'qr' ? (r.refundC || 0) : 0), 0);
  const qrReceived = sales.reduce((n, s) => n + (s.method === 'qr' ? (s.payC0 || 0) : 0), 0);
  // Keep negative QR net when a refund in this period belongs to an earlier QR sale.
  // Clamping to zero would incorrectly move that refund into the cash breakdown.
  const qrC = qrReceived - qrRefunds;
  const cashOnlyC = cashC - qrC; // includes cash-sale refunds and utang payments
  const voidCount = sales.filter((s) => s.status === 'cancelled').length;

  const expensesC = expenses.reduce((n, e) => n + e.amountC, 0);
  const expensesForNetC = expenses.filter((e) => !IN_FOOD_COST.includes(e.category)).reduce((n, e) => n + e.amountC, 0);

  const anyCostSet = menu.some((m) => m.costC != null);
  const complete = missing.size === 0;
  const profitC = complete ? salesC - costC : null;
  const netC = complete ? profitC - expensesForNetC : null;

  const rows = [...foods.values()].filter((f) => f.qty !== 0 || f.salesC !== 0)
    .map((f) => ({ ...f, costC: f.unknownCostQty > 0 ? null : f.costC, profitC: f.unknownCostQty > 0 ? null : f.salesC - f.costC }))
    .sort((a, b) => b.salesC - a.salesC || a.name.localeCompare(b.name));

  return {
    salesC, cashC, qrC, cashOnlyC, returnedC, handedBackC: handedBack, refundCount: returns.length, voidCount, expensesC, expensesForNetC, profitC, netC, owedNowC,
    count: live.length, items, rows,
    complete, anyCostSet, missing: [...missing].sort(),
    noSalesYet: live.length === 0 && returns.length === 0,
  };
}

// ---------- numbers for the graphs ----------
import { addDays, weekRange } from './dates.js';

const dayDiff = (a, b) => { const f = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 86400000); };

// Benta (after refunds) in small steps: by hour for one day, by day (up to 31 days), by week (up to 200 days), otherwise by month.
// Returns { kind: 'hour'|'day'|'week'|'month', points: [{ key, value }] }  (key = hour number, "YYYY-MM-DD" start date, or "YYYY-MM")
export function salesSeries({ sales = [], refunds = [], from, to }) {
  const live = sales.filter((s) => s.status === 'ok');
  const rets = refunds.filter((r) => r.kind === 'return');
  const hourOf = (t) => Math.min(23, Math.max(0, parseInt(String(t || '12:00').slice(0, 2), 10) || 0));
  if (from === to) {
    const vals = new Array(24).fill(0);
    for (const s of live) vals[hourOf(s.time)] += s.totalC;
    for (const r of rets) vals[hourOf(r.time)] -= r.valueC;
    let lo = 6; let hi = 21; // the usual shop hours; widen if something was sold outside them
    vals.forEach((v, i) => { if (v !== 0) { lo = Math.min(lo, i); hi = Math.max(hi, i); } });
    const points = [];
    for (let i = lo; i <= hi; i++) points.push({ key: i, value: vals[i] });
    return { kind: 'hour', points };
  }
  const days = dayDiff(from, to) + 1;
  const kind = days <= 31 ? 'day' : days <= 200 ? 'week' : 'month';
  const bucket = (ymd) => (kind === 'day' ? ymd : kind === 'week' ? weekRange(ymd).from : ymd.slice(0, 7));
  const map = new Map();
  const first = bucket(from);
  if (kind === 'day') for (let d = from; d <= to; d = addDays(d, 1)) map.set(d, 0);
  else if (kind === 'week') for (let d = first; d <= to; d = addDays(d, 7)) map.set(d, 0);
  else {
    let [y, m] = from.split('-').map(Number); const end = to.slice(0, 7);
    for (;;) { const k = `${y}-${String(m).padStart(2, '0')}`; map.set(k, 0); if (k >= end) break; m += 1; if (m > 12) { m = 1; y += 1; } }
  }
  for (const s of live) { const k = bucket(s.date); if (map.has(k)) map.set(k, map.get(k) + s.totalC); }
  for (const r of rets) { const k = bucket(r.date); if (map.has(k)) map.set(k, map.get(k) - r.valueC); }
  return { kind, points: [...map].map(([key, value]) => ({ key, value })) };
}

// The foods sold most (by number of orders), at most n.
export function topFoods(rows, n = 6) {
  return rows.filter((r) => r.qty > 0).sort((a, b) => b.qty - a.qty || b.salesC - a.salesC || a.name.localeCompare(b.name)).slice(0, n);
}

// Gastos added up by type, biggest first: [{ category, amountC }]
export function expensesByCategory(expenses) {
  const map = new Map();
  for (const e of expenses) map.set(e.category, (map.get(e.category) || 0) + e.amountC);
  return [...map].map(([category, amountC]) => ({ category, amountC })).sort((a, b) => b.amountC - a.amountC);
}
