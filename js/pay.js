// Bayad (payment) screen: kabuuan, natanggap na pera (big on-screen keypad), sukli, Kumpirmahin ang Bayad.
// "Hulog / Utang" lets the customer pay part now, or nothing, and owe the rest. It needs the name of the person who owes.
import { h, toast, openSheet, closeTopSheet } from './ui.js';
import { fmt, toCentavos, plain } from './money.js';
import { icon } from './icons.js';
import { keypadEl, nextAmount, attachKeyboard } from './keypad.js';
import { cleanName, customerKey } from './sales.js';
import { T } from './text.js';

const QUICK = [50, 100, 200, 500, 1000];   // part payments (utang)
const CASH_QUICK = [100, 500, 1000];       // cash shortcuts: always these three

// totalC: amount due in centavos.
// qr: { label, img } when the owner saved a payment QR. The "Online" choice ALWAYS shows. With no saved QR it shows a labelled SAMPLE picture and cannot be confirmed.
// confirm({ cashC, customer, phone, method, via }, { show }): async, saves the sale. Then it either closes the sheet or calls show(node) to put the "saved" window in this same sheet.
// customers: people who owed before (names for suggestions, phone numbers).
export function openPayment(totalC, confirm, { customers = [], qr = null } = {}) {
  let cash = '';        // what the cashier typed, as text
  let busy = false;     // true while saving: blocks a second tap
  let utang = false;    // false = bayad nang buo, true = hulog / utang
  let byQr = false;     // true = the customer pays everything by QR
  let name = '';
  let phone = '';

  const cashC = () => toCentavos(cash) || 0;

  const cashEl = h('div', { class: 'cash-amt num', 'aria-live': 'polite' });
  const changeEl = h('div', { class: 'change', role: 'status' });
  const confirmBtn = h('button', { class: 'btn big wide', type: 'button', onclick: go }, T.pay.confirm);
  const quickRow = h('div', { class: 'quick-row' });

  const nameInput = h('input', { id: 'cust-name', class: 'text-input', type: 'text', maxlength: '60', autocomplete: 'off', list: 'cust-names', placeholder: T.pay.namePlaceholder,
    oninput: (e) => {
      name = e.target.value;
      const known = customers.find((c) => c.ckey === customerKey(name));
      if (known && known.phone && !phone) { phone = known.phone; phoneInput.value = phone; }
      paint();
    } });
  const phoneInput = h('input', { id: 'cust-phone', class: 'text-input', type: 'tel', inputmode: 'tel', maxlength: '20', autocomplete: 'off',
    oninput: (e) => { phone = e.target.value; } });
  const utangBox = h('div', { class: 'utang-box stack', hidden: true },
    h('div', { class: 'field' }, h('label', { for: 'cust-name', class: 'label' }, T.pay.nameLabel), nameInput,
      h('datalist', { id: 'cust-names' }, customers.map((c) => h('option', { value: c.name })))),
    h('div', { class: 'field' }, h('label', { for: 'cust-phone', class: 'label' }, T.pay.phoneLabel), phoneInput));

  const modeBtn = (id, ic, text, on) => h('button', { class: 'seg-btn' + (on ? ' on' : ''), type: 'button', id: 'mode-' + id, 'aria-pressed': String(!!on), onclick: () => setMode(id) }, icon(ic, 22), h('span', null, text));
  const fullBtn = modeBtn('cash', 'cash', T.pay.modeFull, true);
  const sample = !qr; // no real QR saved yet: only a labelled sample is shown, and it can never be confirmed
  const shown = qr || { label: '', img: '/img/sample-qr.png' };
  const qrBtn = modeBtn('qr', 'qr', T.pay.modeQr, false);
  const utangBtn = modeBtn('utang', 'utang', T.pay.modeUtang, false);

  const qrBox = h('div', { class: 'qr-box' + (sample ? ' is-sample' : ''), id: 'qr-box', hidden: true },
    sample ? h('p', { class: 'qr-sample', role: 'alert' }, icon('alert', 20), h('span', null, T.pay.qrSample)) : h('p', { class: 'qr-ask' }, T.pay.qrAsk(fmt(totalC))),
    h('img', { class: 'qr-img' + (sample ? ' sample' : ''), src: shown.img, alt: sample ? T.pay.qrSampleAlt : T.pay.qrAlt }),
    sample ? h('p', { class: 'qr-ask' }, T.pay.qrSampleNote) : null,
    sample ? h('button', { class: 'btn secondary small', type: 'button', id: 'qr-setup', onclick: () => { window.addEventListener('popstate', () => { location.hash = '#/settings'; }, { once: true }); closeTopSheet(); } }, T.pay.qrSetup) : null,
    !sample && shown.label ? h('strong', { class: 'qr-name' }, shown.label) : null);
  const cashLabelEl = h('div', { class: 'label' }, T.pay.cashLabel);
  const keys = keypadEl(press);

  function setMode(next) {
    if (busy || next === (byQr ? 'qr' : utang ? 'utang' : 'cash')) return;
    utang = next === 'utang';
    byQr = next === 'qr';
    for (const [b, on] of [[fullBtn, next === 'cash'], [qrBtn, byQr], [utangBtn, utang]]) if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    utangBox.hidden = !utang;
    qrBox.hidden = !byQr;
    for (const el of [cashLabelEl, cashEl, quickRow, keys]) el.hidden = byQr; // no cash is typed when they pay by QR
    renderQuick();
    paint();
  }

  function renderQuick() {
    const list = utang
      ? QUICK.map((p) => p * 100).filter((c) => c < totalC)       // part payments
      : CASH_QUICK.map((p) => p * 100);                           // Exact Pera | 100 | 500 | 1,000 (always the same, easy to find)
    quickRow.replaceChildren(
      ...(utang ? [] : [h('button', { class: 'btn secondary quick', type: 'button', onclick: () => setCash(totalC) }, T.pay.exact)]),
      ...list.map((c) => h('button', { class: 'btn secondary quick', type: 'button', onclick: () => setCash(c) }, fmt(c))));
  }

  function paint() {
    const c = cashC();
    cashEl.textContent = '₱ ' + (cash || '0');
    const who = cleanName(name);
    let ready;
    if (byQr && sample) {
      changeEl.className = 'change short';
      changeEl.textContent = T.pay.qrNeedSet;
      confirmBtn.textContent = T.pay.qrConfirm;
      ready = false;
    } else if (byQr) {
      changeEl.className = 'change verify';
      changeEl.replaceChildren(icon('alert', 20), h('span', null, T.pay.qrHint(fmt(totalC))));
      confirmBtn.textContent = T.pay.qrConfirm;
      ready = true;
    } else if (!utang) {
      if (c === 0) { changeEl.className = 'change'; changeEl.textContent = T.pay.enterCash; }
      else if (c < totalC) { changeEl.className = 'change short'; changeEl.textContent = T.pay.short(fmt(totalC - c)); }
      else { changeEl.className = 'change ok'; changeEl.textContent = T.pay.change(fmt(c - totalC)); }
      ready = c >= totalC;
      confirmBtn.textContent = T.pay.confirm;
    } else {
      confirmBtn.textContent = T.pay.saveUtang;
      if (c >= totalC) { changeEl.className = 'change short'; changeEl.textContent = T.pay.coversAll; ready = false; }
      else if (!who) { changeEl.className = 'change credit'; changeEl.textContent = T.pay.needName(fmt(c), fmt(totalC - c)); ready = false; }
      else { changeEl.className = 'change credit'; changeEl.textContent = T.pay.summary(fmt(c), fmt(totalC - c), who); ready = true; }
    }
    confirmBtn.disabled = busy || !ready;
  }

  function press(key) {
    if (busy || byQr) return;
    cash = nextAmount(cash, key);
    paint();
  }

  function setCash(c) {
    if (busy || byQr) return;
    cash = c % 100 ? plain(c) : String(c / 100);
    paint();
  }

  async function go() {
    if (busy || confirmBtn.disabled || (byQr && sample)) return;
    busy = true;
    paint();
    try {
      await confirm(byQr
        ? { cashC: totalC, customer: '', phone: '', method: 'qr', via: shown.label || '' }
        : { cashC: cashC(), customer: utang ? cleanName(name) : '', phone: utang ? phone : '' }, { show });
    } catch (e) {
      busy = false;
      paint();
      toast(T.sell.saveFail, 'bad');
    }
  }

  const detach = attachKeyboard(press, { onEnter: go, onEscape: () => { if (!busy) closeTopSheet(); } });

  // put another window in this same pop-up (the "sale saved" window) and stop listening to the keyboard
  function show(node) { detach(); sheet.replaceChildren(node); sheet.scrollTop = 0; sheet.focus(); }

  const sheet = openSheet(
    h('div', { class: 'sheet-body pay' },
      h('div', { class: 'row between' },
        h('h2', null, T.pay.title),
        h('button', { class: 'btn secondary', type: 'button', onclick: () => { if (!busy) closeTopSheet(); } }, T.common.back)),
      h('div', { class: 'due' }, h('span', null, T.pay.due), h('strong', { class: 'num' }, fmt(totalC))),
      h('div', { class: 'seg', role: 'group', 'aria-label': T.pay.modeLabel }, fullBtn, qrBtn, utangBtn),
      utangBox,
      qrBox,
      cashLabelEl,
      cashEl,
      quickRow,
      keys,
      changeEl,
      confirmBtn),
    { label: T.pay.title, onClose: detach, wide: true });

  renderQuick();
  paint();
}
