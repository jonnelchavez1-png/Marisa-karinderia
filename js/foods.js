// PAGKAIN tab: all foods and paninda. Anyone can add stock ("Dagdag") or mark "Ubos na".
// Changing a price or puhunan, adding or removing a food needs the PIN.
import { h, openSheet, closeTopSheet, toast } from './ui.js';
import { icon } from './icons.js';
import { fmt } from './money.js';
import { getMenu, adjustStock, setSoldOut, setMenuHidden, addStarterItems } from './db.js';
import { FOOD_CATS, foodState } from './sales.js';
import { openFoodEditor } from './menu.js';
import { requirePin } from './pin.js';
import { T } from './text.js';

let search = '';
let catFilter = 'all';

function productLabel(name) {
  const match = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(name);
  return match ? { name: match[1].trim(), variant: match[2].trim() } : { name, variant: '' };
}

export async function renderFoods(root) {
  const refresh = () => renderFoods(root);
  const menu = await getMenu();
  const usedCats = FOOD_CATS.filter((c) => menu.some((m) => m.cat === c));
  if (catFilter !== 'all' && !usedCats.includes(catFilter)) catFilter = 'all';
  const list = h('div', { class: 'menu-list' });
  const countEl = h('p', { class: 'muted', role: 'status' });

  const chips = h('div', { class: 'filters cats' }, ['all', ...usedCats].map((c) =>
    h('button', { class: 'chip' + (catFilter === c ? ' on' : '') + ' cat-chip-' + c, type: 'button', 'data-cat': c, 'aria-pressed': String(catFilter === c),
      onclick: () => { catFilter = c; refresh(); } }, icon(({ all: 'basket', ulam: 'ulam', kanin: 'rice', inumin: 'drink', paninda: 'goods', gulay: 'foods', iba: 'other' })[c], 16), T.cats[c])));

  function stockTag(m) {
    const st = foodState(m);
    if (st === 'out') return h('span', { class: 'tag out' }, T.foods.outTag);
    if (m.stock == null) return h('span', { class: 'tag soft' }, T.foods.notCounted);
    return h('span', { class: 'tag ' + (st === 'low' ? 'low' : 'good') }, T.foods.left(m.stock) + (st === 'low' ? ' · ' + T.foods.lowTag : ''));
  }

  async function toggleOut(m) {
    try {
      await setSoldOut(m.id, !m.soldOut);
      toast(m.soldOut ? T.foods.markedBack(m.name) : T.foods.markedOut(m.name), 'ok');
    } catch { toast(T.foods.fail, 'bad'); }
    refresh();
  }

  async function toggleHidden(m) {
    try {
      await setMenuHidden(m.id, !m.hidden);
      toast(m.hidden ? T.foods.shownInSell(m.name) : T.foods.hiddenFromSell(m.name), 'ok');
    } catch { toast(T.foods.fail, 'bad'); }
    refresh();
  }

  function paintList() {
    const q = search.trim().toLowerCase();
    const rows = menu.filter((m) => (catFilter === 'all' || m.cat === catFilter) && (!q || m.name.toLowerCase().includes(q)));
    countEl.textContent = T.foods.count(rows.length);
    list.replaceChildren(...(rows.length ? rows.map((m) => {
      const st = foodState(m);
      return h('div', { class: 'menu-row' + (m.hidden ? ' is-hidden' : ''), 'data-id': m.id },
        h('span', { class: 'food-icon list-food-icon cat-icon-' + (m.cat || 'ulam') }, icon(({ ulam: 'ulam', kanin: 'rice', inumin: 'drink', paninda: 'goods', gulay: 'foods', iba: 'other' })[m.cat || 'ulam'] || 'other', 21)),
        h('div', { class: 'menu-info' },
          h('strong', null, productLabel(m.name).name),
          productLabel(m.name).variant ? h('small', { class: 'product-variant' }, productLabel(m.name).variant) : null,
          h('span', { class: 'num' }, fmt(m.priceC) + ' · ', h('small', { class: 'muted' }, m.costC == null ? T.menu.noCost : T.menu.costShort(fmt(m.costC)))),
          h('div', { class: 'row wrap tags' }, stockTag(m), m.hidden ? h('span', { class: 'tag partial' }, T.menu.hiddenTag) : null)),
        h('div', { class: 'menu-btns wrap' },
          h('button', { class: 'btn secondary small', type: 'button', 'data-act': 'visibility', onclick: () => toggleHidden(m) }, m.hidden ? T.foods.showInSell : T.foods.hideFromSell),
          h('button', { class: 'btn small', type: 'button', 'data-act': 'stock', onclick: () => openStock(m, refresh) }, T.foods.stockBtn),
          m.stock === 0 ? null : h('button', { class: 'btn secondary small', type: 'button', 'data-act': 'out', onclick: () => toggleOut(m) }, m.soldOut ? T.foods.backBtn : T.foods.outBtn),
          h('button', { class: 'btn secondary small', type: 'button', 'data-act': 'edit', onclick: async () => { if (await requirePin()) openFoodEditor(m, refresh); } }, T.foods.edit)));
    }) : [h('p', { class: 'empty-state' }, menu.length ? T.foods.noMatch : T.foods.none)]));
  }

  async function addStarter() {
    if (!(await requirePin())) return;
    try { toast(T.foods.starterDone(await addStarterItems()), 'ok'); } catch { toast(T.foods.fail, 'bad'); }
    refresh();
  }

  const searchBox = h('input', { type: 'search', class: 'text-input', id: 'foods-search', 'aria-label': T.foods.search, placeholder: T.foods.search, autocomplete: 'off', value: search,
    oninput: (e) => { search = e.target.value; paintList(); } });

  root.replaceChildren(h('section', { class: 'page' },
    h('div', { class: 'row between' },
      h('h2', null, T.foods.title),
      h('button', { class: 'btn small', type: 'button', id: 'add-food', onclick: async () => { if (await requirePin()) openFoodEditor(null, refresh); } }, T.foods.add)),
    searchBox, chips, countEl, list,
    h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, T.foods.intro),
      h('p', { class: 'muted small' }, T.foods.starterHint),
      h('button', { class: 'btn secondary', type: 'button', id: 'add-starter', onclick: addStarter }, T.foods.starter))));
  paintList();
}

// "Dagdag": add portions after cooking or buying more, or fix the exact number.
function openStock(m, done) {
  const addInput = h('input', { id: 's-add', class: 'text-input num', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0' });
  const setInput = h('input', { id: 's-set', class: 'text-input num', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', value: m.stock != null ? String(m.stock) : '' });
  const err = h('div', { class: 'pin-msg', role: 'alert' });
  let busy = false;

  async function run(fn, okText) {
    if (busy) return;
    busy = true;
    try { await fn(); toast(okText(), 'ok'); closeTopSheet(); } catch (e) { busy = false; err.textContent = e && e.message === 'BAD_STOCK' ? T.foods.needNumber : T.foods.fail; }
  }
  function doAdd() {
    const s = addInput.value.trim();
    if (!/^\d{1,4}$/.test(s) || parseInt(s, 10) < 1) { err.textContent = T.foods.needNumber; addInput.focus(); return; }
    const n = parseInt(s, 10);
    return run(async () => { m = await adjustStock({ id: m.id, add: n }); }, () => T.foods.stockDone(m.name, m.stock));
  }
  function doSet() {
    const s = setInput.value.trim();
    if (!/^\d{1,4}$/.test(s)) { err.textContent = T.foods.needNumberSet; setInput.focus(); return; }
    const n = parseInt(s, 10);
    return run(async () => { m = await adjustStock({ id: m.id, set: n }); }, () => T.foods.stockDone(m.name, m.stock));
  }
  function doStop() { return run(async () => { await adjustStock({ id: m.id, set: null }); }, () => T.foods.stockStopped(m.name)); }
  addInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });
  setInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doSet(); } });

  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, T.foods.stockTitle(m.name)), h('button', { class: 'btn secondary', type: 'button', onclick: closeTopSheet }, T.menu.close)),
      h('p', { class: 'stock-now' }, m.stock != null ? T.foods.stockNow(m.stock) : T.foods.stockNone),
      h('p', { class: 'muted' }, T.foods.stockHint),
      h('div', { class: 'row wrap' }, [5, 10, 20, 30].map((n) => h('button', { class: 'chip', type: 'button', 'data-add': String(n), onclick: () => { addInput.value = String(n); err.textContent = ''; } }, '+' + n))),
      h('div', { class: 'field' }, h('label', { for: 's-add', class: 'label' }, T.foods.stockCustom), addInput),
      h('button', { class: 'btn big wide', type: 'button', id: 's-add-go', onclick: doAdd }, T.foods.stockAdd),
      err,
      h('div', { class: 'card stack' },
        h('h3', null, T.foods.stockSetTitle),
        h('p', { class: 'muted' }, T.foods.stockSetHint),
        h('div', { class: 'row wrap' }, setInput, h('button', { class: 'btn secondary', type: 'button', id: 's-set-go', onclick: doSet }, T.foods.stockSet)),
        m.stock != null ? h('button', { class: 'btn secondary danger-text', type: 'button', onclick: doStop }, T.foods.stockStop) : null)),
    { label: T.foods.stockTitle(m.name), onClose: done });
  addInput.focus();
}
