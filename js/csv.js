// Turns saved sales into a CSV file that opens correctly in Excel and Google Sheets.
import { plain } from './money.js';
import { saleState } from './sales.js';
import { T } from './text.js';

// A cell that starts with = + - @ can run as a formula in Excel. Put an apostrophe in front so it stays plain text.
export function safeCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

const pesos = (list) => list.map(plain).join(',');

function build(header, rows) {
  // BOM first so Excel reads Tagalog letters as UTF-8; Windows line endings for Excel.
  return '﻿' + [header.map(safeCell).join(','), ...rows].join('\r\n') + '\r\n';
}

// Tender totals for one sale: initial payment + later collections - actual refunds.
// Missing historical payment methods stay Unclassified unless an old refund has a known fallback method.
function saleTender(sale, refunds = []) {
  const received = { cash: 0, qr: 0, other: 0 };
  const initial = Math.max(0, sale.payC0 || 0);
  if (sale.method === 'qr') received.qr += initial;
  else if (sale.method === 'cash') received.cash += initial;
  else received.other += initial;
  for (const p of sale.payments || []) {
    const key = p.method === 'cash' ? 'cash' : p.method === 'qr' ? 'qr' : 'other';
    received[key] += Math.max(0, p.amountC || 0);
  }
  const refunded = { cash: 0, qr: 0, other: 0 };
  for (const r of refunds.filter((x) => x.saleNo === sale.no)) {
    if (Number.isInteger(r.cashRefundC) || Number.isInteger(r.qrRefundC) || Number.isInteger(r.unclassifiedRefundC)) {
      const cash = r.cashRefundC || 0; const qr = r.qrRefundC || 0; const other = r.unclassifiedRefundC || 0;
      if (cash + qr + other === (r.refundC || 0)) { refunded.cash += cash; refunded.qr += qr; refunded.other += other; }
      else refunded.other += r.refundC || 0;
    } else {
      const key = r.method === 'cash' ? 'cash' : r.method === 'qr' ? 'qr' : 'other';
      refunded[key] += r.refundC || 0;
    }
  }
  return { received, refunded, net: {
    cash: received.cash - refunded.cash,
    qr: received.qr - refunded.qr,
    other: received.other - refunded.other,
  } };
}

// One row per sale. Tender columns reconcile initial payments, later collections and actual refunds.
// Cancelled sales stay in the file, marked as cancelled.
export function salesToCsv(sales, refunds = []) {
  return build(T.csv.sales, sales.map((s) => {
    const t = saleTender(s, refunds);
    const base = [s.no, s.date, s.time, T.records.state[saleState(s)], s.customer || '', s.items.map((i) => `${i.name} x${i.qty}`).join('; ')];
    const amounts = [s.totalC, s.returnedC || 0, s.paidC, s.balanceC, s.cashC, s.changeC, s.refundedC || 0,
      t.received.cash, t.received.qr, t.received.other, t.refunded.cash, t.refunded.qr, t.refunded.other,
      t.net.cash, t.net.qr, t.net.other];
    const method = s.method === 'qr' ? (s.via ? 'Online ' + s.via : 'Online') : s.method === 'cash' ? 'Cash' : 'Unclassified / Legacy';
    return [...base.map(safeCell), ...pesos(amounts).split(','), safeCell(method)].join(',');
  }));
}

// One row per actual refund/void event, dated when the money/items were returned.
export function refundsToCsv(refunds) {
  const rows = refunds.map((r) => {
    let cash = 0; let qr = 0; let other = 0;
    if (Number.isInteger(r.cashRefundC) || Number.isInteger(r.qrRefundC) || Number.isInteger(r.unclassifiedRefundC)) {
      const c = r.cashRefundC || 0; const q = r.qrRefundC || 0; const u = r.unclassifiedRefundC || 0;
      if (c + q + u === (r.refundC || 0)) { cash = c; qr = q; other = u; }
      else other = r.refundC || 0;
    } else if (r.method === 'cash') cash = r.refundC || 0;
    else if (r.method === 'qr') qr = r.refundC || 0;
    else other = r.refundC || 0;
    const items = (r.items || []).map((i) => `${i.name} x${i.qty}`).join('; ');
    return [r.date, r.time || '', r.saleNo, r.kind === 'void' ? T.csv.refundVoid : T.csv.refundReturn,
      r.customer || '', items, plain(r.valueC || 0), plain(cash), plain(qr), plain(other), plain(r.refundC || 0), r.reason || '']
      .map((v, i) => i === 6 || (i >= 7 && i <= 10) ? v : safeCell(v)).join(',');
  });
  return build(T.csv.refunds, rows);
}

// One row per expense (gastos).
export function expensesToCsv(expenses) {
  return build(T.csv.expenses, expenses.map((e) =>
    [safeCell(e.date), safeCell(T.exp.cats[e.category] || e.category), plain(e.amountC), safeCell(e.note || '')].join(',')));
}

// One row per payment received for utang.
export function paymentsToCsv(payments) {
  return build(T.csv.payments, payments.map((p) =>
    [p.date, p.time, p.name, plain(p.amountC), p.method === 'cash' ? T.records.method.cash : p.method === 'qr' ? T.records.method.qr : T.records.method.other, (p.applied || []).map((a) => '#' + a.no).join('; ')].map((v, i) => (i === 3 ? v : safeCell(v))).join(',')));
}

export function downloadText(filename, text, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
