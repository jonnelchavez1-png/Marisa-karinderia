// Printing through the device's own print window, so ANY printer works (Wi-Fi, Bluetooth, USB, or "Save as PDF").
// We build the paper into a hidden block, switch the page to "print mode" (css hides the app), and call window.print().
// Paper widths: 58 mm and 80 mm (receipt rolls) or A4. Not tested with a real printer.
import { h, toast } from './ui.js';
import { fmt } from './money.js';
import { getMeta, setMeta, getSale } from './db.js';
import { T } from './text.js';
import { printerConnected, sendReceiptToPrinter } from './printer-connection.js';

export const PAPERS = ['58', '80', 'a4'];
const DEFAULTS = () => ({ shop: T.appName, header: '', footer: T.print.defaultFooter, paper: '58', auto: false });
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export async function getPrintCfg() {
  const saved = await getMeta('print');
  return cleanCfg({ ...DEFAULTS(), ...(saved && typeof saved === 'object' ? saved : {}) });
}
export function cleanCfg(c) {
  return { shop: clip(c.shop, 60) || T.appName, header: clip(c.header, 120), footer: clip(c.footer, 120), paper: PAPERS.includes(c.paper) ? c.paper : '58', auto: c.auto === true };
}
export const savePrintCfg = (c) => setMeta('print', cleanCfg(c));

// ----- the paper (plain blocks; css makes them look like a receipt) -----
const hr = () => h('div', { class: 'rc-hr' });
const line = (a, b, cls = '') => h('div', { class: 'rc-line ' + cls }, h('span', null, a), b == null ? null : h('span', { class: 'num' }, b));
const head = (cfg, title, sub) => [
  h('div', { class: 'rc-shop' }, cfg.shop),
  cfg.header ? h('div', { class: 'rc-center' }, cfg.header) : null,
  hr(), title ? h('div', { class: 'rc-title' }, title) : null, sub ? h('div', { class: 'rc-sub' }, sub) : null];
const foot = (cfg) => [hr(), cfg.footer ? h('div', { class: 'rc-center' }, cfg.footer) : null];

// Cash, Online, Utang (nothing paid) or Hulog (part paid)
function saleMethodText(sale) {
  if (sale.customer && sale.balanceC > 0) return sale.paidC > 0 ? T.print.methodPartial : T.print.methodUtang;
  if (sale.method === 'qr') return T.print.methodOnline;
  if (sale.method === 'cash') return T.print.methodCash;
  return T.records.method.other;
}

function saleTenderText(sale) {
  if (sale.method === 'qr') return T.print.viaQr(sale.via);
  if (sale.method === 'cash') return T.print.cash;
  return T.records.method.other;
}

export function receiptNode(sale, cfg) {
  const cancelled = sale.status === 'cancelled';
  return h('div', { class: 'rc' },
    head(cfg, T.print.receiptNo(sale.no), `${sale.date} ${sale.time || ''}`.trim()),
    cancelled ? h('div', { class: 'rc-void' }, T.print.voided) : null,
    hr(),
    sale.items.map((i) => line(`${i.qty} × ${i.name}`, fmt(i.priceC * i.qty))),
    hr(),
    line(T.print.total, fmt(sale.totalC), 'rc-big'),
    line(T.print.method, saleMethodText(sale)),
    sale.returnedC > 0 ? line(T.print.returned, '−' + fmt(sale.returnedC)) : null,
    line(saleTenderText(sale), fmt(sale.cashC)),
    sale.changeC > 0 ? line(T.print.change, fmt(sale.changeC)) : null,
    sale.customer ? line(T.print.customer, sale.customer) : null,
    sale.customer ? line(T.print.paid, fmt(sale.paidC)) : null,
    sale.customer && sale.balanceC > 0 && !cancelled ? line(T.print.balance, fmt(sale.balanceC), 'rc-big') : null,
    foot(cfg));
}

// st = result of computeStats; owedC = everything still owed; label = the period in words
export function summaryNode({ st, owedC, label }, cfg) {
  const C = T.dash.cards;
  const profit = st.profitC == null ? T.dash.incomplete : fmt(st.profitC);
  const net = st.netC == null ? T.dash.incomplete : fmt(st.netC);
  return h('div', { class: 'rc' },
    head(cfg, T.print.summary, `${T.print.period}: ${label}`),
    line(C.sales, fmt(st.salesC), 'rc-big'),
    line(C.count, String(st.count)), line(C.items, String(st.items)),
    hr(),
    line(T.records.method.cash, fmt(st.cashOnlyC)), line(T.records.method.qr, fmt(st.qrC)), st.unclassifiedC ? line(T.records.method.other, fmt(st.unclassifiedC)) : null, line(C.expenses, fmt(st.expensesC)),
    line(C.profit, profit), line(C.net, net),
    hr(),
    line(C.owed, fmt(owedC), 'rc-big'),
    foot(cfg));
}

// groups = [{ name, total, count, oldest }]
export function owedNode({ groups, total, today }, cfg) {
  return h('div', { class: 'rc' },
    head(cfg, T.print.owedList, T.print.asOf(today)),
    groups.length ? groups.map((g) => line(g.name, fmt(g.total))) : null,
    hr(),
    line(T.print.totalOwed, fmt(total), 'rc-big'),
    foot(cfg));
}

// one person: g = { name, total, sales: [{ no, date, items, balanceC }] }, pays = [{ date, amountC }]
export function statementNode({ g, pays, today }, cfg) {
  return h('div', { class: 'rc' },
    head(cfg, `${T.print.statement}: ${g.name}`, T.print.asOf(today)),
    h('div', { class: 'rc-sub' }, T.print.unpaidSales),
    g.sales.map((s) => [line(`#${s.no} · ${s.date}`, fmt(s.balanceC)), h('div', { class: 'rc-note' }, s.items.map((i) => `${i.name} x${i.qty}`).join(', '))]),
    hr(),
    line(T.print.totalOwed, fmt(g.total), 'rc-big'),
    pays.length ? [hr(), h('div', { class: 'rc-sub' }, T.print.payments), pays.slice(0, 15).map((p) => line(`${p.date} · ${p.method === 'qr' ? T.records.method.qr : p.method === 'cash' ? T.records.method.cash : T.records.method.other}`, fmt(p.amountC)))] : null,
    foot(cfg));
}

export function testNode(cfg) {
  return h('div', { class: 'rc' }, head(cfg, 'TEST', new Date().toLocaleString(T.locale)), h('div', { class: 'rc-center' }, T.print.testLine), foot(cfg));
}

// ----- send to the printer -----
// The paper size is a tiny css file (58 mm, 80 mm or A4) linked only for printing. A page size cannot be set from script.
function setPaperSheet(paper) {
  let link = document.getElementById('paper-css');
  if (!link) { link = h('link', { rel: 'stylesheet', media: 'print', id: 'paper-css' }); document.head.append(link); }
  const href = `/css/paper-${paper}.css`;
  if (link.getAttribute('href') === href && link.sheet) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { link.removeEventListener('load', done); link.removeEventListener('error', done); resolve(); };
    link.addEventListener('load', done); link.addEventListener('error', done);
    link.setAttribute('href', href);
    setTimeout(done, 1500); // never wait long: print anyway
  });
}

export async function printNode(node, cfg) {
  if (printerConnected()) {
    const sent = await sendReceiptToPrinter(node);
    if (sent) return;
  }
  await setPaperSheet(cfg.paper);
  let root = document.getElementById('print-root');
  if (!root) { root = h('div', { id: 'print-root', 'aria-hidden': 'true' }); document.body.append(root); }
  root.className = 'print-root paper-' + cfg.paper;
  root.replaceChildren(node);
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); root.replaceChildren(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  try { window.print(); } catch (e) { done(); throw e; }
  // some browsers never send "afterprint": clean up later anyway
  setTimeout(() => { if (document.body.classList.contains('printing')) done(); }, 120000);
}

export async function printReceipt(no) {
  const [sale, cfg] = await Promise.all([getSale(no), getPrintCfg()]);
  if (!sale) throw new Error('NO_SALE');
  await printNode(receiptNode(sale, cfg), cfg);
}

// Build the paper from the saved printer settings and print it. A problem shows a message instead of breaking the screen.
export async function safePrint(make) {
  try { const cfg = await getPrintCfg(); await printNode(await make(cfg), cfg); }
  catch { toast(T.print.failed, 'bad'); }
}
