// The window after a sale is saved: the change (or the online / utang result) in BIG letters, then "I-print ang Resibo" and "DONE".
// It replaces the small message, so the cashier cannot miss the sukli. The sale is already saved when this shows.
import { h, toast, closeTopSheet } from './ui.js';
import { icon } from './icons.js';
import { fmt } from './money.js';
import { printReceipt } from './print.js';
import { T } from './text.js';

// res: what saveSale gave back. cashC: cash the customer handed over. method: 'qr' for an online payment.
export function saleDoneNode(res, { totalC, cashC, method }) {
  const D = T.done;
  const owed = res.balanceC > 0;
  let kind, big, note;
  if (owed) {
    kind = 'owed';
    big = [h('span', { class: 'done-label' }, D.owed), h('strong', { class: 'num done-amt' }, fmt(res.balanceC)), h('span', { class: 'done-sub' }, D.owedBy(res.customer || ''))];
    note = res.paidC > 0 ? D.partial(fmt(res.paidC), fmt(res.balanceC)) : '';
  } else if (method === 'qr') {
    kind = 'online';
    big = [h('span', { class: 'done-label' }, D.online), h('strong', { class: 'num done-amt' }, fmt(totalC))];
  } else if (res.changeC > 0) {
    kind = 'change';
    big = [h('span', { class: 'done-label' }, D.change), h('strong', { class: 'num done-amt' }, fmt(res.changeC))];
  } else {
    kind = 'exact';
    big = [h('span', { class: 'done-sub' }, D.noChange)];
  }
  const received = method === 'qr' ? totalC : owed ? res.paidC : cashC;
  return h('div', { class: 'sheet-body stack done-box', id: 'sale-done-box' },
    h('div', { class: 'done-head' }, h('span', { class: 'done-tick' }, icon('check', 26)), h('h2', null, D.saved(res.no))),
    h('div', { class: 'done-big ' + kind, role: 'status', id: 'done-big' }, big),
    note ? h('p', { class: 'done-note' }, note) : null,
    h('div', { class: 'done-rows' },
      h('div', null, h('span', null, D.total), h('strong', { class: 'num' }, fmt(totalC))),
      received > 0 ? h('div', null, h('span', null, D.received), h('strong', { class: 'num' }, fmt(received))) : null),
    h('div', { class: 'done-btns' },
      h('button', { class: 'btn secondary big', type: 'button', id: 'sale-print', onclick: () => { printReceipt(res.no).catch(() => toast(T.print.failed, 'bad')); } }, icon('print', 20), T.done.print),
      h('button', { class: 'btn big', type: 'button', id: 'sale-done', onclick: closeTopSheet }, T.done.done)));
}
