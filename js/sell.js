// BENTA (sell) screen: food buttons, running order, Burahin ang Order, Bayad.
// Phones and narrow screens: a bar at the bottom always shows the count, the total and Bayad; tapping the count opens the order.
// Wide landscape tablets: the order sits at the side.
import { h, toast, openSheet, closeTopSheet, confirmSheet } from './ui.js';
import { icon } from './icons.js';
import { fmt } from './money.js';
import { getMenu, getSales, saveSale, getCustomers, localParts } from './db.js';
import { FOOD_CATS, foodState } from './sales.js';
import { openPayment } from './pay.js';
import { getQr } from './qr.js';
import { saleDoneNode } from './done.js';
import { T } from './text.js';
import { productPhoto } from './product-images.js';

const DRAFT_KEY = 'marisa.draft';
const MAX_QTY = 99;

let menu = [];
const order = new Map(); // menu id -> quantity
let draftLoaded = false;
let search = '';
let catFilter = 'all';

function productLabel(name) {
  const match = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(name);
  return match ? { name: match[1].trim(), variant: match[2].trim() } : { name, variant: '' };
}

function loadDraft() {
  if (draftLoaded) return;
  draftLoaded = true;
  try {
    for (const [id, qty] of JSON.parse(localStorage.getItem(DRAFT_KEY) || '[]')) {
      if (Number.isInteger(qty) && qty > 0) order.set(id, Math.min(qty, MAX_QTY));
    }
  } catch { /* no saved draft: fine */ }
}
function saveDraft() {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify([...order])); } catch { /* storage blocked: fine */ }
}

const newUid = () => (crypto.randomUUID ? crypto.randomUUID() : 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2));

export async function renderSell(root) {
  loadDraft();
  menu = (await getMenu()).filter((m) => !m.hidden && foodState(m) !== 'out');

  // Rank cooked dishes using this device's actual sales history (net of returned portions).
  // If no history exists or quantities tie, use a familiar karinderia-first fallback order.
  const salesHistory = await getSales();
  const soldQty = new Map();
  for (const sale of salesHistory) {
    if (sale.status !== 'ok') continue;
    for (const item of (sale.items || [])) soldQty.set(item.id, (soldQty.get(item.id) || 0) + (item.qty || 0));
    for (const ret of (sale.returns || [])) {
      for (const item of (ret.items || [])) soldQty.set(item.id, Math.max(0, (soldQty.get(item.id) || 0) - (item.qty || 0)));
    }
  }
  const usualDishOrder = [
    'adobo', 'adobong manok', 'pork adobo', 'menudo', 'pork menudo', 'sinigang',
    'pork sinigang', 'tinola', 'chicken tinola', 'pork giniling', 'fried chicken',
    'ginisang gulay', 'pinakbet', 'monggo', 'chopsuey', 'ginisang ampalaya',
    'tortang talong', 'laing', 'pritong isda', 'pork bbq', 'tapa', 'fried pork chop',
    'chicken afritada', 'chicken curry', 'beef caldereta', 'bistek tagalog'
  ];
  const usualRank = new Map(usualDishOrder.map((name, index) => [name, index]));
  menu.sort((a, b) => {
    const aDish = a.cat === 'ulam' || a.cat === 'gulay';
    const bDish = b.cat === 'ulam' || b.cat === 'gulay';
    if (aDish !== bDish) return aDish ? -1 : 1;
    const soldDifference = (soldQty.get(b.id) || 0) - (soldQty.get(a.id) || 0);
    if (soldDifference) return soldDifference;
    const aRank = usualRank.get(String(a.name || '').trim().toLowerCase()) ?? 999;
    const bRank = usualRank.get(String(b.name || '').trim().toLowerCase()) ?? 999;
    if (aRank !== bRank) return aRank - bRank;
    return (a.sort || 0) - (b.sort || 0);
  });
  for (const [id, qty] of [...order]) { // the menu may have changed since the order was started
    const m = menu.find((x) => x.id === id);
    if (!m || foodState(m) === 'out') order.delete(id);
    else if (m.stock != null && qty > m.stock) order.set(id, m.stock);
  }
  saveDraft();

  const byId = new Map(menu.map((m) => [m.id, m]));
  const lines = () => [...order].map(([id, qty]) => ({ m: byId.get(id), qty }));
  const total = () => lines().reduce((sum, l) => sum + l.m.priceC * l.qty, 0);

  const usedCats = FOOD_CATS.filter((c) => menu.some((m) => (m.cat || 'ulam') === c));
  if (catFilter !== 'all' && !usedCats.includes(catFilter)) catFilter = 'all';
  const grid = h('div', { class: 'menu-grid' });
  const chips = h('div', { class: 'filters cats' });
  const searchBox = h('input', { type: 'search', class: 'text-input search food-search', id: 'food-search', 'aria-label': T.sell.search, placeholder: T.sell.search, autocomplete: 'off', value: search,
    oninput: (e) => { search = e.target.value; drawGrid(); } });

  function drawChips() {
    chips.replaceChildren(...['all', ...usedCats].map((c) =>
      h('button', { class: 'chip' + (catFilter === c ? ' on' : '') + ' cat-chip-' + c, type: 'button', 'data-cat': c, 'aria-pressed': String(catFilter === c),
        onclick: () => { catFilter = c; drawChips(); drawGrid(); } }, icon(c === 'all' ? 'basket' : ({ ulam: 'ulam', gulay: 'foods', kanin: 'rice', inumin: 'drink', paninda: 'goods', iba: 'other' }[c]), 16), T.cats[c])));
  }

  function drawGrid() {
    const q = search.trim().toLowerCase();
    const shown = menu.filter((m) => (catFilter === 'all' || (m.cat || 'ulam') === catFilter) && (!q || m.name.toLowerCase().includes(q)));
    grid.replaceChildren(...(shown.length ? shown.map((m) => {
      const state = foodState(m);
      const note = state === 'out' ? T.sell.out : m.stock != null ? (state === 'low' ? T.sell.stockLow(m.stock) : T.sell.stockLeft(m.stock)) : '';
      const cat = m.cat || 'ulam';
      const foodIcon = ({ ulam: 'ulam', gulay: 'foods', kanin: 'rice', inumin: 'drink', paninda: 'goods', iba: 'other' })[cat] || 'other';
      const photo = productPhoto(m.name);
      return h('button', { class: 'food cat-' + cat + (photo ? ' has-photo' : '') + (state === 'out' ? ' out' : state === 'low' ? ' low' : ''), type: 'button', 'data-id': m.id, 'aria-disabled': state === 'out' ? 'true' : null, onclick: () => selectProduct(m.id) },
        photo ? h('img', { class: 'food-photo', src: photo, alt: m.name, loading: 'lazy', decoding: 'async' }) : h('span', { class: 'food-icon' }, icon(foodIcon, 21)),
        h('span', { class: 'food-name' }, productLabel(m.name).name),
        productLabel(m.name).variant ? h('span', { class: 'product-variant' }, productLabel(m.name).variant) : null,
        h('span', { class: 'food-price num' }, fmt(m.priceC)),
        note ? h('span', { class: 'food-stock' }, note) : null);
    }) : [h('p', { class: 'muted empty-state' }, menu.length ? T.sell.noMatch : T.sell.noFoods)]));
  }

  function paintPicked() {
    for (const card of grid.querySelectorAll('.food')) card.classList.toggle('picked', order.has(card.dataset.id));
  }

  const list = h('div', { class: 'order-list' });
  const totalEl = h('strong', { class: 'num total-amt' });
  const payBtn = h('button', { class: 'btn big wide', type: 'button', onclick: startPayment }, T.sell.complete);
  const barCount = h('span', { class: 'bar-count' });
  const barView = h('span', { class: 'bar-view' }, h('span', { class: 'bar-view-text' }, T.sell.viewHint), icon('chevronUp', 16)); // shows that the order can be opened
  const barTotal = h('strong', { class: 'bar-total num', id: 'bar-total' });
  const barPay = h('button', { class: 'btn big', type: 'button', id: 'bar-pay', onclick: startPayment }, T.pay.title);
  const barClear = h('button', { class: 'btn secondary icon-btn', type: 'button', id: 'bar-clear', 'aria-label': T.sell.clear, onclick: clearOrder }, icon('trash', 22));
  const bar = h('div', { class: 'checkbar', role: 'group', 'aria-label': T.sell.barLabel },
    h('button', { class: 'bar-sum', type: 'button', id: 'view-order', 'aria-label': T.sell.viewOrder, onclick: openOrder }, h('span', { class: 'bar-line' }, barCount, barView), barTotal),
    barClear,
    barPay);
  const clearBtn = h('button', { class: 'btn secondary big', type: 'button', onclick: clearOrder }, T.sell.clear);

  function selectProduct(id) {
    // A product card selects the item once. Change its quantity only in the Order Summary.
    if (order.has(id)) return;
    add(id, 1);
  }

  function add(id, delta) {
    const m = byId.get(id);
    const next = (order.get(id) || 0) + delta;
    if (delta > 0 && m) {
      if (foodState(m) === 'out') { toast(T.sell.outToast(m.name), 'bad'); return; }
      if (m.stock != null && next > m.stock) { toast(T.sell.onlyLeft(m.name, m.stock), 'bad'); return; }
    }
    if (next <= 0) order.delete(id);
    else order.set(id, Math.min(next, MAX_QTY));
    saveDraft();
    paint();
  }

  function lineRows() {
    return order.size ? lines().map(({ m, qty }) =>
      h('div', { class: 'line', 'data-id': m.id },
        h('div', { class: 'line-name' }, h('span', null, productLabel(m.name).name), productLabel(m.name).variant ? h('small', { class: 'product-variant' }, productLabel(m.name).variant) : null, h('small', { class: 'muted num' }, fmt(m.priceC * qty))),
        h('div', { class: 'stepper' },
          h('button', { class: 'step', type: 'button', 'aria-label': T.sell.lessOf(m.name), onclick: () => add(m.id, -1) }, '−'),
          h('span', { class: 'qty num' }, String(qty)),
          h('button', { class: 'step', type: 'button', 'aria-label': T.sell.moreOf(m.name), onclick: () => add(m.id, 1) }, '+'),
          h('button', { class: 'step remove', type: 'button', 'aria-label': T.sell.removeOf(m.name), onclick: () => add(m.id, -MAX_QTY) }, '✕')))
    ) : [h('p', { class: 'muted empty-order' }, T.sell.emptyOrder)];
  }

  let sheetList = null; // the order list inside the order pop-up, while it is open
  let sheetTotal = null;

  function paint() {
    paintPicked();
    list.replaceChildren(...lineRows());
    if (sheetList) { sheetList.replaceChildren(...lineRows()); sheetTotal.textContent = fmt(total()); }
    totalEl.textContent = fmt(total());
    const count = [...order.values()].reduce((a, b) => a + b, 0);
    barCount.textContent = count ? T.sell.inOrder(count) : T.sell.emptyBar;
    barView.hidden = !count;
    barTotal.textContent = fmt(total());
    for (const b of [payBtn, clearBtn, barPay, barClear]) b.classList.toggle('dim', order.size === 0);
    bar.classList.toggle('empty', order.size === 0);
  }

  // Narrow screens: the order list opens as a pop-up from the bar.
  function openOrder() {
    sheetList = h('div', { class: 'order-list sheet-order' });
    sheetTotal = h('strong', { class: 'num total-amt', id: 'sheet-total' });
    let goPay = false;
    openSheet(
      h('div', { class: 'sheet-body stack' },
        h('div', { class: 'row between' }, h('h2', null, T.sell.order), h('button', { class: 'btn secondary small', type: 'button', onclick: closeTopSheet }, T.common.close)),
        sheetList,
        h('div', { class: 'total-row' }, h('span', null, T.sell.total), sheetTotal),
        h('div', { class: 'order-btns' },
          h('button', { class: 'btn secondary big', type: 'button', id: 'sheet-clear', onclick: async () => { await clearOrder(); if (!order.size) closeTopSheet(); } }, T.sell.clear),
          h('button', { class: 'btn big', type: 'button', id: 'sheet-pay', onclick: () => { if (!order.size) { toast(T.sell.needItem, 'bad'); return; } goPay = true; closeTopSheet(); } }, T.pay.title))),
      { label: T.sell.order, onClose: () => { sheetList = null; sheetTotal = null; if (goPay) setTimeout(startPayment, 0); } });
    paint();
  }

  async function clearOrder() {
    if (!order.size) { toast(T.sell.alreadyEmpty); return; }
    if (await confirmSheet({ title: T.sell.clearTitle, message: T.sell.clearMsg, yes: T.sell.clearYes, no: T.sell.clearNo, danger: true })) {
      order.clear();
      saveDraft();
      paint();
    }
  }

  async function startPayment() {
    if (!order.size) { toast(T.sell.needItem, 'bad'); return; }
    const items = lines().map(({ m, qty }) => ({ id: m.id, name: m.name, priceC: m.priceC, costC: m.costC ?? null, qty }));
    const totalC = items.reduce((s, i) => s + i.priceC * i.qty, 0);
    const uid = newUid(); // one id per payment screen: saving twice can only ever make one sale
    let customers = [];
    try { customers = await getCustomers(); } catch { /* suggestions are optional */ }
    const qr = await getQr(); // null when the owner has not saved a QR: then there is no QR choice
    openPayment(totalC, async ({ cashC, customer, phone, method, via }, { show }) => {
      const ts = Date.now();
      const { date, time } = localParts(ts);
      let res;
      try {
        res = await saveSale({ uid, ts, date, time, items, totalC, cashC, customer, phone, method, via, status: 'ok' });
      } catch (e) {
        if (e && e.message === 'OUT_OF_STOCK') { // someone else sold the last portions, or it was marked Ubos na: nothing was saved
          closeTopSheet();
          toast(T.sell.short((e.items || []).map((x) => T.sell.shortItem(x.name, x.left)).join(', ')), 'bad');
          if (root.isConnected) renderSell(root);
          return;
        }
        throw e;
      }
      order.clear();
      saveDraft();
      if (root.isConnected) renderSell(root); // stock numbers changed
      if (res.duplicate) { closeTopSheet(); return; } // the same payment screen already saved this sale
      show(saleDoneNode(res, { totalC, cashC, method })); // the "saved" window: big sukli, print, DONE
      // optional: print the receipt by itself (Setting > Printer). A printing problem never undoes the sale.
    }, { customers, qr });
  }

  root.replaceChildren(h('section', { class: 'sell' },
    h('div', { class: 'menu-pane' },
      h('div', { class: 'food-tools' }, searchBox, chips),
      grid),
    h('aside', { class: 'order-pane', 'aria-label': T.sell.orderLabel },
      h('div', { class: 'order-head' }, h('h2', null, T.sell.order)),
      list,
      h('div', { class: 'order-foot' },
        h('div', { class: 'total-row' }, h('span', null, T.sell.total), totalEl),
        h('div', { class: 'order-btns' }, clearBtn, payBtn))),
    bar));
  drawChips();
  drawGrid();
  paint();
}
