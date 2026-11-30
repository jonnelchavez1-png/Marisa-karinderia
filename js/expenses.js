// Add or fix one expense (gastos). Big category buttons, the same number pad as the payment screen.
import { h, openSheet, closeTopSheet, confirmSheet, toast } from './ui.js';
import { fmt, toCentavos, plain } from './money.js';
import { keypadEl, nextAmount, attachKeyboard } from './keypad.js';
import { saveExpense, deleteExpense, localParts } from './db.js';
import { EXPENSE_CATS } from './sales.js';
import { requirePin } from './pin.js';
import { T } from './text.js';

const newId = () => 'e' + (crypto.randomUUID ? crypto.randomUUID().slice(0, 12) : Date.now().toString(36) + Math.random().toString(36).slice(2, 8));

// expense: an existing one to fix (or null for a new one). date: the date to start with. onDone: refresh the screen behind.
export function openExpenseEditor({ expense = null, date, onDone }) {
  const today = localParts(Date.now()).date;
  let category = expense ? expense.category : '';
  let amount = expense ? (expense.amountC % 100 ? plain(expense.amountC) : String(expense.amountC / 100)) : '';
  let busy = false;

  const amountEl = h('div', { class: 'cash-amt num', 'aria-live': 'polite' });
  const err = h('div', { class: 'pin-msg', role: 'alert' });
  const dateInput = h('input', { id: 'x-date', class: 'text-input', type: 'date', max: today, value: expense ? expense.date : (date || today) });
  const noteInput = h('input', { id: 'x-note', class: 'text-input', type: 'text', maxlength: '100', autocomplete: 'off', placeholder: T.exp.notePlaceholder, value: expense ? expense.note : '' });

  const chipBtns = new Map(EXPENSE_CATS.map((c) => [c, h('button', { class: 'chip cat' + (c === category ? ' on' : ''), type: 'button', 'data-cat': c, 'aria-pressed': String(c === category),
    onclick: () => { category = c; paintCats(); err.textContent = ''; } }, T.exp.cats[c])]));
  function paintCats() { for (const [c, b] of chipBtns) { b.classList.toggle('on', c === category); b.setAttribute('aria-pressed', String(c === category)); } }
  function paintAmount() { amountEl.textContent = '₱ ' + (amount || '0'); }
  const press = (k) => { if (!busy) { amount = nextAmount(amount, k); err.textContent = ''; paintAmount(); } };
  const detach = attachKeyboard(press);

  async function save() {
    if (busy) return;
    const amountC = toCentavos(amount) || 0;
    if (!category) { err.textContent = T.exp.needCategory; return; }
    if (amountC <= 0) { err.textContent = T.exp.needAmount; return; }
    busy = true;
    try {
      await saveExpense({ id: expense ? expense.id : newId(), ts: expense ? expense.ts : Date.now(), category, amountC, date: dateInput.value || today, note: noteInput.value });
      toast(expense ? T.exp.updated : T.exp.saved, 'ok');
      closeTopSheet();
    } catch { busy = false; err.textContent = T.exp.fail; }
  }

  async function remove() {
    if (busy) return;
    if (!(await requirePin())) return;
    if (!(await confirmSheet({ title: T.exp.deleteTitle, message: T.exp.deleteMsg, yes: T.exp.deleteYes, no: T.common.no, danger: true }))) return;
    try { await deleteExpense(expense.id); toast(T.exp.deleted, 'ok'); closeTopSheet(); } catch { err.textContent = T.exp.fail; }
  }

  openSheet(
    h('div', { class: 'sheet-body pay' },
      h('div', { class: 'row between' }, h('h2', null, expense ? T.exp.editTitle : T.exp.addTitle), h('button', { class: 'btn secondary', type: 'button', onclick: closeTopSheet }, T.common.back)),
      h('div', { class: 'label' }, T.exp.category),
      h('div', { class: 'cat-grid' }, [...chipBtns.values()]),
      h('div', { class: 'label' }, T.exp.amount),
      amountEl,
      h('div', { class: 'field' }, h('label', { for: 'x-date', class: 'label' }, T.exp.date), dateInput),
      h('div', { class: 'field' }, h('label', { for: 'x-note', class: 'label' }, T.exp.note), noteInput),
      keypadEl(press),
      err,
      h('button', { class: 'btn big wide', type: 'button', onclick: save }, T.exp.save),
      expense ? h('button', { class: 'btn secondary danger-text wide', type: 'button', onclick: remove }, T.exp.delete) : null),
    { label: expense ? T.exp.editTitle : T.exp.addTitle, wide: true, onClose: () => { detach(); if (onDone) onDone(); } });
  paintAmount();
  void fmt;
}
