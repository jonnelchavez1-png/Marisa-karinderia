// The editor for ONE food: name, price, puhunan (cost), category, optional stock count, shown/hidden, place in the list, remove.
// Old sales never change (each sale kept its own copy of the name, price and cost).
import { h, openSheet, closeTopSheet, confirmSheet, toast } from './ui.js';
import { parseMoney, plain } from './money.js';
import { saveMenuItem, deleteMenuItem, moveMenuItem } from './db.js';
import { FOOD_CATS, guessCat } from './sales.js';
import { T } from './text.js';

const newId = () => 'm' + (crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
const pesos = (c) => (c % 100 ? plain(c) : String(c / 100));

// item = the food to change, or null for a new one. done() runs when the editor closes (to refresh the list behind it).
export function openFoodEditor(item, done) {
  const isNew = !item;
  const nameInput = h('input', { id: 'm-name', class: 'text-input', type: 'text', maxlength: '40', autocomplete: 'off', value: item ? item.name : '' });
  const priceInput = h('input', { id: 'm-price', class: 'text-input num', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0', value: item ? pesos(item.priceC) : '' });
  const costInput = h('input', { id: 'm-cost', class: 'text-input num', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0', value: item && item.costC != null ? pesos(item.costC) : '' });
  const shown = h('input', { id: 'm-shown', type: 'checkbox', checked: item ? !item.hidden : true });
  const track = h('input', { id: 'm-track', type: 'checkbox', checked: !!(item && item.stock != null) });
  const stockInput = h('input', { id: 'm-stock', class: 'text-input num', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', value: item && item.stock != null ? String(item.stock) : '' });
  const stockBox = h('div', { class: 'field' }, h('label', { for: 'm-stock', class: 'label' }, T.menu.stockLabel), stockInput, h('small', { class: 'muted' }, T.menu.stockHint));
  let cat = item ? item.cat : '';
  const err = h('div', { class: 'pin-msg', role: 'alert' });
  const warn = h('div', { class: 'pin-msg warn' });
  let busy = false;

  const catBtns = new Map(FOOD_CATS.map((c) => [c, h('button', { class: 'chip', type: 'button', 'data-cat': c, onclick: () => { cat = c; paintCats(); } }, T.cats[c])]));
  function paintCats() { const shownCat = cat || guessCat(nameInput.value); for (const [c, b] of catBtns) { b.classList.toggle('on', c === shownCat); b.setAttribute('aria-pressed', String(c === shownCat)); } }
  function paintStock() { stockBox.hidden = !track.checked; }
  track.addEventListener('change', () => { paintStock(); if (track.checked) stockInput.focus(); });
  nameInput.addEventListener('input', paintCats);

  async function save() {
    if (busy) return;
    const name = nameInput.value.replace(/\s+/g, ' ').trim();
    const priceC = parseMoney(priceInput.value);
    const costText = costInput.value.trim();
    const costC = costText === '' ? null : parseMoney(costText);
    if (!name) { err.textContent = T.menu.needName; nameInput.focus(); return; }
    if (!priceC || priceC <= 0) { err.textContent = T.menu.needPrice; priceInput.focus(); return; }
    if (costText !== '' && costC === null) { err.textContent = T.menu.badCost; costInput.focus(); return; }
    let stock; // undefined = leave the saved number alone
    if (!track.checked) stock = null;
    else if (!item || item.stock == null || stockInput.value.trim() !== String(item.stock)) {
      const s = stockInput.value.trim();
      if (!/^\d{1,4}$/.test(s)) { err.textContent = T.menu.badStock; stockInput.focus(); return; }
      stock = parseInt(s, 10);
    }
    busy = true;
    try {
      await saveMenuItem({ id: item ? item.id : newId(), name, priceC, costC, hidden: !shown.checked, sort: item ? item.sort : undefined, cat: cat || guessCat(name), stock, soldOut: item ? item.soldOut : false });
      toast(isNew ? T.menu.added : T.menu.saved, 'ok');
      closeTopSheet();
    } catch (e) {
      busy = false;
      err.textContent = e.message === 'DUP_NAME' ? T.menu.dupName : e.message === 'BAD_PRICE' ? T.menu.needPrice : e.message === 'BAD_COST' ? T.menu.badCost : e.message === 'BAD_STOCK' ? T.menu.badStock : e.message === 'NEED_NAME' ? T.menu.needName : T.menu.fail;
    }
  }

  async function remove() {
    if (!(await confirmSheet({ title: T.menu.removeTitle(item.name), message: T.menu.removeMsg, yes: T.menu.removeYes, no: T.menu.removeNo, danger: true }))) return;
    try { await deleteMenuItem(item.id); toast(T.menu.removed, 'ok'); closeTopSheet(); } catch { err.textContent = T.menu.fail; }
  }

  async function move(dir) {
    try { await moveMenuItem(item.id, dir); toast(T.menu.saved, 'ok'); } catch { err.textContent = T.menu.fail; }
  }

  const checkOver = () => {
    const p = parseMoney(priceInput.value); const c = costInput.value.trim() === '' ? null : parseMoney(costInput.value);
    warn.textContent = p && c != null && c > p ? T.menu.costOver : '';
  };
  priceInput.addEventListener('input', checkOver); costInput.addEventListener('input', checkOver);
  for (const el of [nameInput, priceInput, costInput, stockInput]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });

  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, isNew ? T.menu.newTitle : T.menu.editTitle(item.name)), h('button', { class: 'btn secondary', type: 'button', onclick: closeTopSheet }, T.menu.close)),
      h('div', { class: 'field' }, h('label', { for: 'm-name', class: 'label' }, T.menu.name), nameInput),
      h('div', { class: 'field' }, h('label', { for: 'm-price', class: 'label' }, T.menu.price + ' (₱)'), priceInput),
      h('div', { class: 'field' }, h('label', { for: 'm-cost', class: 'label' }, T.menu.cost + ' (₱)'), costInput, h('small', { class: 'muted' }, T.menu.costHint)),
      warn,
      h('div', { class: 'field' }, h('span', { class: 'label' }, T.menu.cat), h('div', { class: 'row wrap' }, [...catBtns.values()])),
      h('label', { class: 'check', for: 'm-track' }, track, h('span', null, T.menu.track)),
      stockBox,
      h('label', { class: 'check', for: 'm-shown' }, shown, h('span', null, T.menu.visible)),
      err,
      h('button', { class: 'btn big wide', type: 'button', onclick: save }, T.menu.save),
      isNew ? null : h('div', { class: 'field' }, h('span', { class: 'label' }, T.menu.orderLabel),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn secondary small', type: 'button', 'data-act': 'up', onclick: () => move(-1) }, '▲ ' + T.menu.moveUp),
          h('button', { class: 'btn secondary small', type: 'button', 'data-act': 'down', onclick: () => move(1) }, '▼ ' + T.menu.moveDown))),
      isNew ? null : h('button', { class: 'btn secondary danger-text wide', type: 'button', onclick: remove }, T.menu.remove)),
    { label: isNew ? T.menu.newTitle : T.menu.editTitle(item.name), onClose: done });
  paintCats(); paintStock();
  nameInput.focus();
}
