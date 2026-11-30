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

// One row per sale. Money columns are plain numbers (pesos with 2 decimals) so they can be added up in Excel.
// Cancelled sales stay in the file, marked as cancelled.
export function salesToCsv(sales) {
  return build(T.csv.sales, sales.map((s) =>
    [s.no, s.date, s.time, T.records.state[saleState(s)], s.customer || '', s.items.map((i) => `${i.name} x${i.qty}`).join('; ')].map(safeCell).join(',')
    + ',' + pesos([s.totalC, s.returnedC || 0, s.paidC, s.balanceC, s.cashC, s.changeC, s.refundedC || 0])
    + ',' + safeCell(s.method === 'qr' ? (s.via ? 'Online ' + s.via : 'Online') : 'Cash')));
}

// One row per expense (gastos).
export function expensesToCsv(expenses) {
  return build(T.csv.expenses, expenses.map((e) =>
    [safeCell(e.date), safeCell(T.exp.cats[e.category] || e.category), plain(e.amountC), safeCell(e.note || '')].join(',')));
}

// One row per payment received for utang.
export function paymentsToCsv(payments) {
  return build(T.csv.payments, payments.map((p) =>
    [p.date, p.time, p.name, plain(p.amountC), p.applied.map((a) => '#' + a.no).join('; ')].map((v, i) => (i === 3 ? v : safeCell(v))).join(',')));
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
