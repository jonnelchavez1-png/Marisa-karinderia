// Mag-refund (return some items) and I-void ang Benta (cancel the whole sale). Both need the PIN and a written reason.
// Same rules as AnyJuanPOS: a refund first reduces what the customer still owes, only extra paid money is handed back;
// a sale that already has a refund cannot be voided; voided and refunded sales stay in Talaan.
import { h, openSheet, closeTopSheet, closeAllSheets, toast } from './ui.js';
import { fmt } from './money.js';
import { returnItems, voidSale, getMenu } from './db.js';
import { planReturn, returnedQty } from './sales.js';
import { requirePin } from './pin.js';
import { askReason } from './reason.js';
import { T } from './text.js';

const newUid = () => (crypto.randomUUID ? crypto.randomUUID() : 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2));

const problem = (e) => (e && e.message === 'NOT_ALLOWED' ? T.refund.gone : e && e.message === 'HAS_RETURNS' ? T.refund.hasReturns : T.refund.fail);

export async function startVoid(sale, onDone) {
  if ((sale.returnedC || 0) > 0) { toast(T.refund.hasReturns, 'bad'); return; }
  if (!(await requirePin())) return;
  const tracked = new Set((await getMenu()).filter((m) => m.stock != null).map((m) => m.id));
  const money = (sale.paidC > 0 ? T.refund.voidMoney(fmt(sale.paidC)) : T.refund.voidNoMoney) + (sale.items.some((i) => tracked.has(i.id)) ? ' ' + T.refund.voidStock : '');
  const reason = await askReason({
    title: T.refund.voidTitle(sale.no), message: T.refund.voidMsg, extra: h('p', { class: 'void-money' }, money),
    chips: T.refund.voidReasons, confirm: T.refund.voidConfirm, danger: true,
  });
  if (!reason) return;
  try {
    const res = await voidSale({ saleNo: sale.no, reason, uid: newUid() });
    closeAllSheets();
    toast(T.refund.voidDone(sale.no, res.refundC > 0 ? fmt(res.refundC) : ''), 'ok');
    if (onDone) onDone();
  } catch (e) { toast(problem(e), 'bad'); }
}

export async function startRefund(sale, onDone) {
  if (!(await requirePin())) return;
  const picks = new Map(); // item id -> how many to return
  const tracked = new Set((await getMenu()).filter((m) => m.stock != null).map((m) => m.id)); // foods whose stock is counted
  const restock = h('input', { id: 'restock', type: 'checkbox' });
  const restockRow = h('div', { class: 'stack', hidden: true },
    h('label', { class: 'check', for: 'restock' }, restock, h('span', null, T.refund.restock)),
    h('small', { class: 'muted' }, T.refund.restockHint));
  const uid = newUid();
  let busy = false;

  const lines = h('div', { class: 'detail-lines' });
  const summary = h('div', { class: 'change', role: 'status' });
  const err = h('div', { class: 'pin-msg', role: 'alert' });
  const reason = h('input', { id: 'reason', class: 'text-input', type: 'text', maxlength: '120', autocomplete: 'off', placeholder: T.refund.reasonPlaceholder });
  const okBtn = h('button', { class: 'btn big wide', type: 'button', onclick: go }, T.refund.confirm);

  const left = (i) => i.qty - returnedQty(sale, i.id);
  const plan = () => {
    const list = [...picks].filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty }));
    if (!list.length) return null;
    try { return planReturn(sale, list); } catch { return null; }
  };

  function paint() {
    lines.replaceChildren(...sale.items.map((i) => {
      const remain = left(i);
      const q = picks.get(i.id) || 0;
      return h('div', { class: 'line', 'data-id': i.id },
        h('div', { class: 'line-name' }, h('span', null, `${i.name} · ${fmt(i.priceC)}`), h('small', { class: 'muted' }, remain > 0 ? T.refund.left(remain) : T.refund.allReturned)),
        remain > 0 ? h('div', { class: 'stepper' },
          h('button', { class: 'step', type: 'button', 'aria-label': T.refund.less(i.name), disabled: q === 0, onclick: () => { picks.set(i.id, q - 1); err.textContent = ''; paint(); } }, '−'),
          h('span', { class: 'qty num' }, String(q)),
          h('button', { class: 'step', type: 'button', 'aria-label': T.refund.more(i.name), disabled: q >= remain, onclick: () => { picks.set(i.id, q + 1); err.textContent = ''; paint(); } }, '+')) : null);
    }));
    const p = plan();
    if (!p) { summary.className = 'change'; summary.textContent = T.refund.needItems; }
    else {
      summary.className = 'change ok';
      summary.textContent = `${T.refund.worth}: ${fmt(p.valueC)}`
        + (p.debtCutC > 0 ? ` · ${T.refund.reduceDebt}: ${fmt(p.debtCutC)}` : '')
        + (p.refundC > 0 ? ` · ${T.refund.cashBack}: ${fmt(p.refundC)}` : '');
    }
    restockRow.hidden = !(p && p.lines.some((l) => tracked.has(l.id)));
    okBtn.disabled = busy || !p;
  }

  async function go() {
    const p = plan();
    const why = reason.value.replace(/\s+/g, ' ').trim();
    if (!p) { err.textContent = T.refund.needItems; return; }
    if (!why) { err.textContent = T.refund.needReason; reason.focus(); return; }
    if (busy) return;
    busy = true; paint();
    try {
      const res = await returnItems({ saleNo: sale.no, picks: p.lines.map((l) => ({ id: l.id, qty: l.qty })), reason: why, uid, restock: restock.checked && !restockRow.hidden });
      closeAllSheets();
      toast(res.duplicate ? T.refund.gone : T.refund.done(sale.no, res.refundC > 0 ? fmt(res.refundC) : '', res.debtCutC > 0 ? fmt(res.debtCutC) : ''), 'ok');
      if (onDone) onDone();
    } catch (e) { busy = false; paint(); err.textContent = problem(e); }
  }

  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, T.refund.title(sale.no)), h('button', { class: 'btn secondary', type: 'button', onclick: () => { if (!busy) closeTopSheet(); } }, T.common.back)),
      h('p', { class: 'muted' }, T.refund.intro),
      lines, summary,
      h('label', { for: 'reason', class: 'label' }, T.refund.reasonLabel),
      h('div', { class: 'row wrap' }, T.refund.reasons.map((c) => h('button', { class: 'chip', type: 'button', onclick: () => { reason.value = c; err.textContent = ''; } }, c))),
      restockRow, reason, err, okBtn),
    { label: T.refund.title(sale.no) });
  paint();
}
