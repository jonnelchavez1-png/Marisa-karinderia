// TALAAN (records): every sale, filter by date or "May Utang", details, kabuuan, download as CSV.
import { h, openSheet, closeTopSheet, toast } from './ui.js';
import { fmt } from './money.js';
import { getSales, getUnpaidSales, localParts } from './db.js';
import { salesToCsv, downloadText } from './csv.js';
import { saleState } from './sales.js';
import { openReceive } from './receive.js';
import { startRefund, startVoid } from './refund.js';
import { reportSwitch } from './reportnav.js';
import { safePrint, receiptNode } from './print.js';
import { icon } from './icons.js';
import { T } from './text.js';

let mode = 'today'; // today | yesterday | unpaid | date | all
let pickedDate = '';

const addDays = (ymd, n) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return localParts(new Date(y, m - 1, d + n, 12).getTime()).date;
};

export function niceDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(T.locale, { month: 'short', day: 'numeric', year: 'numeric' });
}
export function niceTime(hhmm) {
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, hh, mm).toLocaleTimeString(T.locale, { hour: 'numeric', minute: '2-digit' });
}

function range() {
  const today = localParts(Date.now()).date;
  if (mode === 'today') return { from: today, to: today, label: T.records.today };
  if (mode === 'yesterday') { const y = addDays(today, -1); return { from: y, to: y, label: T.records.yesterday }; }
  if (mode === 'date' && pickedDate) return { from: pickedDate, to: pickedDate, label: niceDate(pickedDate) };
  if (mode === 'unpaid') return { from: null, to: null, label: T.records.labelUnpaid };
  return { from: null, to: null, label: T.records.all };
}

export async function renderRecords(root) {
  const r = range();
  const sales = mode === 'unpaid' ? (await getUnpaidSales()).reverse() : await getSales(r.from, r.to);
  const counted = sales.filter((s) => s.status !== 'cancelled'); // cancelled sales stay listed but are left out of totals
  const sum = counted.reduce((t, s) => t + s.totalC - (s.returnedC || 0), 0); // after refunds
  const owed = counted.reduce((t, s) => t + s.balanceC, 0);
  const refresh = () => renderRecords(root);

  const chip = (id, text) => h('button', { class: 'chip' + (mode === id ? ' on' : ''), 'data-mode': id, type: 'button', 'aria-pressed': String(mode === id),
    onclick: () => { mode = id; refresh(); } }, text);

  const dateInput = h('input', { type: 'date', class: 'date-input', 'aria-label': T.records.pickDate, value: mode === 'date' ? pickedDate : '',
    max: localParts(Date.now()).date,
    onchange: (e) => { if (e.target.value) { pickedDate = e.target.value; mode = 'date'; refresh(); } } });

  const rows = sales.map((s) => {
    const st = saleState(s);
    const when = (mode === 'all' || mode === 'unpaid' ? niceDate(s.date) + ' · ' : '') + niceTime(s.time);
    return h('button', { class: 'sale-row' + (st === 'cancelled' ? ' cancelled' : ''), type: 'button', 'data-no': s.no, onclick: () => showSale(s, refresh) },
      h('span', { class: 'sale-no' }, '#' + s.no),
      h('span', { class: 'sale-main' },
        h('span', { class: 'sale-items' }, s.items.map((i) => `${i.name} x${i.qty}`).join(', ')),
        h('small', { class: 'muted' }, when + (s.customer && st !== 'paid' ? ' · ' + s.customer : '') + (st === 'cancelled' ? ' · ' + T.records.state.cancelled : ''))),
      h('span', { class: 'sale-amts' },
        h('strong', { class: 'num sale-total' }, fmt(st === 'cancelled' ? s.totalC : s.totalC - (s.returnedC || 0))),
        s.method === 'qr' ? h('span', { class: 'tag qr' }, T.records.tagQr) : null,
        s.returnedC > 0 ? h('span', { class: 'tag refunded' }, T.records.refunded(fmt(s.returnedC))) : null,
        st === 'partial' || st === 'unpaid' ? h('span', { class: 'tag ' + st }, T.records.state[st] + ' ' + fmt(s.balanceC)) : null));
  });

  function download() {
    if (!sales.length) { toast(T.records.nothingToDownload, 'bad'); return; }
    const stamp = localParts(Date.now()).date;
    const name = mode === 'all' ? 'lahat' : mode === 'unpaid' ? 'may-utang' : (r.from || stamp);
    downloadText(`marisa-benta-${name}.csv`, salesToCsv(sales));
    toast(T.records.downloaded, 'ok');
  }

  root.replaceChildren(h('section', { class: 'records' },
    reportSwitch('records'),
    h('div', { class: 'filters' },
      chip('today', T.records.today), chip('yesterday', T.records.yesterday), chip('unpaid', T.records.unpaid), chip('all', T.records.all), dateInput),
    h('div', { class: 'summary', role: 'status' },
      h('div', null, h('span', { class: 'muted' }, r.label), h('div', { class: 'summary-count' }, T.records.count(counted.length))),
      h('div', { class: 'right' },
        h('span', { class: 'muted' }, mode === 'unpaid' ? T.records.owed : T.records.total),
        h('div', { class: 'summary-total num' }, fmt(mode === 'unpaid' ? owed : sum)),
        mode !== 'unpaid' && owed > 0 ? h('div', { class: 'owed-line' }, T.records.owedIn(fmt(owed))) : null),
      h('button', { class: 'btn secondary', type: 'button', onclick: download }, T.records.download)),
    sales.length
      ? h('div', { class: 'sale-list' }, rows)
      : h('p', { class: 'empty-state' }, mode === 'all' ? T.records.noneAll : mode === 'unpaid' ? T.records.noneUnpaid : T.records.none)));
}

function showSale(s, refresh) {
  const st = saleState(s);
  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' },
        h('h2', null, T.records.saleTitle(s.no)),
        h('button', { class: 'btn secondary', type: 'button', onclick: closeTopSheet }, T.common.close)),
      h('p', { class: 'muted' }, niceDate(s.date) + ' · ' + niceTime(s.time) + (st === 'cancelled' ? ' · ' + T.records.cancelled : '')),
      st === 'cancelled' && s.voidReason ? h('p', { class: 'void-note' }, T.refund.voidedWhy(s.voidReason)) : null,
      h('div', { class: 'detail-lines' }, s.items.map((i) =>
        h('div', { class: 'detail-line' },
          h('span', null, `${i.qty} × ${i.name}`),
          h('span', { class: 'muted num' }, fmt(i.priceC) + ' ' + T.records.each),
          h('strong', { class: 'num' }, fmt(i.priceC * i.qty))))),
      h('div', { class: 'detail-sum' },
        h('div', null, h('span', null, T.records.total2), h('strong', { class: 'num' }, fmt(s.totalC))),
        s.returnedC > 0 ? h('div', null, h('span', null, T.records.returned), h('strong', { class: 'num' }, '−' + fmt(s.returnedC))) : null,
        s.method === 'qr'
          ? h('div', null, h('span', null, T.records.viaQr(s.via)), h('strong', { class: 'num' }, fmt(s.cashC)))
          : h('div', null, h('span', null, T.records.cash), h('strong', { class: 'num' }, fmt(s.cashC))),
        s.changeC > 0 ? h('div', null, h('span', null, T.records.change), h('strong', { class: 'num' }, fmt(s.changeC))) : null,
        s.customer ? h('div', null, h('span', null, T.records.debtor), h('strong', null, s.customer)) : null,
        s.customer ? h('div', null, h('span', null, T.records.paid), h('strong', { class: 'num' }, fmt(s.paidC))) : null,
        s.refundedC > 0 ? h('div', null, h('span', null, T.records.moneyBack), h('strong', { class: 'num' }, fmt(s.refundedC))) : null,
        s.customer ? h('div', { class: 'owe-row' }, h('span', null, T.records.balance), h('strong', { class: 'num' }, fmt(s.balanceC))) : null),
      s.payments && s.payments.length
        ? h('div', { class: 'stack' }, h('h3', null, T.records.laterPayments),
          s.payments.map((p) => h('div', { class: 'kv' }, h('span', null, niceDate(p.date) + ' · ' + niceTime(p.time)), h('strong', { class: 'num' }, fmt(p.amountC)))))
        : null,
      s.returns && s.returns.length
        ? h('div', { class: 'stack' }, h('h3', null, T.refund.returnsTitle),
          s.returns.map((x) => h('div', { class: 'refund-item' },
            h('div', { class: 'kv' }, h('span', null, niceDate(x.date) + ' · ' + niceTime(x.time)), h('strong', { class: 'num' }, '−' + fmt(x.valueC))),
            h('small', { class: 'muted' }, x.items.map((i) => `${i.name} x${i.qty}`).join(', ') + ' · ' + x.reason + (x.refundC > 0 ? ' · ' + T.refund.cashBack + ' ' + fmt(x.refundC) : '')))))
        : null,
      st === 'partial' || st === 'unpaid'
        ? h('button', { class: 'btn big wide', type: 'button', onclick: () => openReceive({ target: { saleNo: s.no }, who: s.customer, owedC: s.balanceC, onDone: refresh }) }, T.records.receive)
        : null,
      h('button', { class: 'btn secondary wide', type: 'button', id: 'print-receipt', onclick: () => safePrint((cfg) => receiptNode(s, cfg)) }, icon('print', 20), T.print.printReceipt),
      st !== 'cancelled'
        ? h('div', { class: 'row wrap' },
          h('button', { class: 'btn secondary', type: 'button', 'data-act': 'refund', onclick: () => startRefund(s, refresh) }, T.refund.button),
          s.returnedC > 0 ? null : h('button', { class: 'btn secondary danger-text', type: 'button', 'data-act': 'void', onclick: () => startVoid(s, refresh) }, T.refund.voidButton))
        : null),
    { label: T.records.saleTitle(s.no) });
}
