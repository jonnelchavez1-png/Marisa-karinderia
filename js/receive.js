// "Tumanggap ng Bayad": the owner receives money for utang (part or all). Used from Talaan and from Buod.
import { h, toast, openSheet, closeTopSheet, closeAllSheets } from './ui.js';
import { fmt, toCentavos, plain } from './money.js';
import { keypadEl, nextAmount, attachKeyboard } from './keypad.js';
import { receivePayment } from './db.js';
import { T } from './text.js';

const QUICK = [50, 100, 200, 500, 1000];
const newUid = () => (crypto.randomUUID ? crypto.randomUUID() : 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2));

// target: { saleNo } for one sale, or { ckey } for everything that person owes (oldest sale first)
// who: the person's name (for messages)   owedC: how much is owed (the most that can be received)
// onDone(): called after a payment is saved, so the screen behind can refresh
export function openReceive({ target, who, owedC, onDone }) {
  let text = '';
  let busy = false;
  let method = 'cash';
  const uid = newUid(); // one id for this screen: tapping Confirm twice can only receive the money once
  const amountC = () => toCentavos(text) || 0;

  const cashMethodBtn = h('button', { class: 'btn secondary selected', type: 'button', onclick: () => { if (!busy) { method = 'cash'; paintMethod(); } } }, T.receive.cash);
  const qrMethodBtn = h('button', { class: 'btn secondary', type: 'button', onclick: () => { if (!busy) { method = 'qr'; paintMethod(); } } }, T.receive.qr);
  const methodRow = h('div', { class: 'quick-row', role: 'group', 'aria-label': T.receive.method }, cashMethodBtn, qrMethodBtn);
  function paintMethod() {
    cashMethodBtn.className = method === 'cash' ? 'btn secondary selected' : 'btn secondary';
    qrMethodBtn.className = method === 'qr' ? 'btn secondary selected' : 'btn secondary';
  }
  const amountEl = h('div', { class: 'cash-amt num', 'aria-live': 'polite' });
  const noteEl = h('div', { class: 'change', role: 'status' });
  const okBtn = h('button', { class: 'btn big wide', type: 'button', onclick: go }, T.receive.confirm);

  function paint() {
    const c = amountC();
    amountEl.textContent = '₱ ' + (text || '0');
    if (c === 0) { noteEl.className = 'change'; noteEl.textContent = T.receive.enter; }
    else if (c > owedC) { noteEl.className = 'change short'; noteEl.textContent = T.receive.tooMuch(fmt(owedC)); }
    else { noteEl.className = 'change ok'; noteEl.textContent = T.receive.preview(fmt(c), owedC - c > 0 ? fmt(owedC - c) : ''); }
    okBtn.disabled = busy || c === 0 || c > owedC;
  }

  const press = (k) => { if (!busy) { text = nextAmount(text, k); paint(); } };
  const setAmount = (c) => { if (!busy) { text = c % 100 ? plain(c) : String(c / 100); paint(); } };

  async function go() {
    if (busy || okBtn.disabled) return;
    busy = true;
    paint();
    const amount = amountC();
    try {
      const res = await receivePayment({ ...target, amountC: amount, method, uid });
      closeAllSheets();
      if (res.duplicate) toast(T.receive.nothing);
      else toast(T.receive.ok(fmt(amount), res.who || who, res.owedAfter > 0 ? fmt(res.owedAfter) : ''), 'ok');
      if (onDone) onDone();
    } catch (e) {
      busy = false;
      paint();
      toast(e && e.message === 'BAD_AMOUNT' ? T.receive.nothing : T.receive.fail, 'bad');
    }
  }

  const detach = attachKeyboard(press, { onEnter: go, onEscape: () => { if (!busy) closeTopSheet(); } });

  const quick = [
    h('button', { class: 'btn secondary quick', type: 'button', onclick: () => setAmount(owedC) }, T.receive.payAll(fmt(owedC))),
    ...QUICK.map((p) => p * 100).filter((c) => c < owedC)
      .map((c) => h('button', { class: 'btn secondary quick', type: 'button', onclick: () => setAmount(c) }, fmt(c))),
  ];

  openSheet(
    h('div', { class: 'sheet-body pay' },
      h('div', { class: 'row between' },
        h('h2', null, T.receive.title(who)),
        h('button', { class: 'btn secondary', type: 'button', onclick: () => { if (!busy) closeTopSheet(); } }, T.common.back)),
      h('div', { class: 'due' }, h('span', null, T.receive.owes), h('strong', { class: 'num' }, fmt(owedC))),
      h('div', { class: 'label' }, T.receive.method),
      methodRow,
      h('div', { class: 'label' }, T.receive.amountLabel),
      amountEl,
      h('div', { class: 'quick-row' }, quick),
      keypadEl(press),
      noteEl,
      okBtn),
    { label: T.receive.title(who), onClose: detach, wide: true });
  paint();
}
