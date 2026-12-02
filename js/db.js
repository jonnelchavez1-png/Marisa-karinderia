// The ONLY file that talks to IndexedDB. Screens call these functions and never touch the database directly.
// Keeping it in one place means we can add optional cloud sync later without rewriting the screens.
//
// Stores:  sales (key: no)   menu (key: id)   expenses (key: id)   meta (key: key)
//          customers (key: ckey)  = people who have utang (name + optional phone)
//          payments (key: uid)    = money received later for utang (one row per payment, each can cover several sales)
// A sale keeps its own copy of each item's name, price and cost at that moment (old sales never change).
//          refunds (key: uid)     = every time money/items went back: kind 'return' (items refunded) or 'void' (whole sale cancelled)
// A sale also keeps: paidC (money kept so far), balanceC (still owed), unpaid (1 while balanceC > 0),
//   payC0 (what was paid at the moment of the sale), returnedC (value of items refunded), refundedC (cash handed back),
//   returns [] (the refunds, for the detail screen), voidReason/voidTs when voided (status 'cancelled').
// Version 2 upgrade: sales saved by version 1 get the new fields filled in; nothing is lost.

import { cleanName, customerKey, cleanPhone, planReturn, EXPENSE_CATS } from './sales.js';
import { isYmd } from './dates.js';
import { DATA_STORES, SAVED_META } from './backup.js';
import { FOOD_CATS, guessCat } from './sales.js';

const DB_NAME = 'marisa-pos';
const DB_VERSION = 2;

// [name, price in centavos, category]. The first five keep their old ids (m1..m5). Prices are only SAMPLES: the owner edits them in Pagkain.
export const DEFAULT_MENU = [
  ['Regular Ulam', 6000, 'ulam'],
  ['Kanin', 1500, 'kanin'],
  ['Sinigang', 6000, 'ulam'],
  ['Bulalo', 6000, 'ulam'],
  ['Nilaga', 6000, 'ulam'],
  ['Adobo', 6000, 'ulam'],
  ['Menudo', 6000, 'ulam'],
  ['Kaldereta', 6000, 'ulam'],
  ['Tinola', 6000, 'ulam'],
  ['Pritong Isda', 6000, 'ulam'],
  ['Crispy Fry', 2500, 'ulam'],
  ['Ginisang Gulay', 5000, 'ulam'],
  ['Pinakbet', 5000, 'ulam'],
  ['Sinangag', 2500, 'kanin'],
  ['Softdrink Mismo', 2000, 'inumin'],
  ['Tubig', 1500, 'inumin'],
  ['Iced Tea', 1500, 'inumin'],
  ['Kape (tasa)', 1000, 'inumin'],
  ['Itlog', 1200, 'paninda'],
  ['Mantika (tingi)', 1500, 'paninda'],
  ['Mantika (1 litro)', 15000, 'paninda'],
  ['Toyo (tingi)', 800, 'paninda'],
  ['Toyo (bote)', 2500, 'paninda'],
  ['Suka (tingi)', 800, 'paninda'],
  ['Suka (bote)', 2500, 'paninda'],
  ['Ketchup (tingi)', 500, 'paninda'],
  ['Ketchup (bote)', 4500, 'paninda'],
  ['Patis (tingi)', 800, 'paninda'],
  ['Asin', 500, 'paninda'],
  ['Asukal (tingi)', 500, 'paninda'],
  ['Kape Sachet', 1000, 'paninda'],
  ['Instant Noodles', 1500, 'paninda'],
];

// Gives a menu item from an older version the new fields (category, stock, sold out).
export function upgradeMenuItem(m) {
  if (m.cat !== undefined && m.stock !== undefined && m.soldOut !== undefined) return m;
  return { ...m, cat: m.cat || guessCat(m.name), stock: m.stock ?? null, soldOut: !!m.soldOut };
}

// Gives a sale from an older version the fields the newer screens expect.
export function upgradeSale(s) {
  if (s.returns && s.payC0 !== undefined) return s;
  const later = (s.payments || []).reduce((n, p) => n + p.amountC, 0);
  return { ...s, payC0: s.payC0 ?? Math.max(0, (s.paidC || 0) - later), returns: s.returns || [], returnedC: s.returnedC || 0, refundedC: s.refundedC || 0 };
}

// The starter menu: used the first time the app opens and after "Reset all".
function seedMenu(menu) {
  DEFAULT_MENU.forEach(([name, priceC, cat], i) => {
    menu.put({ id: 'm' + (i + 1), name, priceC, costC: null, hidden: false, sort: i + 1, cat, stock: null, soldOut: false });
  });
}

let opening = null;

export function openDb() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) { reject(new Error('NO_IDB')); return; }
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(e); return; }
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      const tx = req.transaction;
      if (ev.oldVersion < 1) {
        const sales = db.createObjectStore('sales', { keyPath: 'no' });
        sales.createIndex('uid', 'uid', { unique: true }); // a sale can only be saved once
        sales.createIndex('date', 'date');
        sales.createIndex('unpaid', 'unpaid'); // 1 = still owes money: lets the utang list open fast however many sales exist
        db.createObjectStore('menu', { keyPath: 'id' });
        db.createObjectStore('expenses', { keyPath: 'id' });
        db.createObjectStore('meta', { keyPath: 'key' });
        db.createObjectStore('customers', { keyPath: 'ckey' });
        const pays = db.createObjectStore('payments', { keyPath: 'uid' }); // uid = one tap on "Tanggapin ang Bayad": can only be saved once
        pays.createIndex('ckey', 'ckey');
        pays.createIndex('date', 'date');
        seedMenu(tx.objectStore('menu'));
      }
      if (ev.oldVersion < 2) {
        tx.objectStore('expenses').createIndex('date', 'date');
        const refunds = db.createObjectStore('refunds', { keyPath: 'uid' });
        refunds.createIndex('date', 'date');
        refunds.createIndex('saleNo', 'saleNo');
        if (ev.oldVersion >= 1) { // fill the new fields on sales saved by version 1
          const cur = tx.objectStore('sales').openCursor();
          cur.onsuccess = () => {
            const c = cur.result;
            if (!c) return;
            c.update(upgradeSale(c.value));
            c.continue();
          };
        }
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error('OPEN_FAILED'));
    req.onblocked = () => reject(new Error('BLOCKED'));
  });
  opening.catch(() => { opening = null; });
  return opening;
}

// request -> promise. "soft" = an error here does not cancel the whole transaction (we handle it).
const rq = (request, soft) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = (ev) => {
    if (soft) { ev.preventDefault(); ev.stopPropagation(); }
    reject(request.error);
  };
});

function run(stores, mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let out;
    t.oncomplete = () => resolve(out);
    t.onabort = () => reject(t.error || new Error('ABORTED'));
    Promise.resolve().then(() => fn(t)).then((v) => { out = v; }, (err) => {
      try { t.abort(); } catch { /* already finished */ }
      reject(err);
    });
  }));
}

export function localParts(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

// Saves one sale. The number is given inside the same transaction, so two sales never share a number.
// input: { uid, ts, date, time, items, totalC, cashC, customer?, phone?, status? }  (all money in centavos)
//   cashC >= totalC  -> paid in full, the rest is change (sukli)
//   cashC <  totalC  -> partial or full utang: a customer name is required, the rest is owed
// A second save of the same sale (double tap) is ignored: returns { duplicate: true }.
export function saveSale(input) {
  const { totalC, cashC } = input;
  if (!Number.isInteger(totalC) || totalC <= 0 || !Number.isInteger(cashC) || cashC < 0) return Promise.reject(new Error('BAD_AMOUNT'));
  const paidC = Math.min(cashC, totalC);
  const balanceC = totalC - paidC;
  const changeC = Math.max(0, cashC - totalC);
  const status = input.status || 'ok';
  const customer = balanceC > 0 ? cleanName(input.customer) : '';
  if (balanceC > 0 && !customer) return Promise.reject(new Error('CUSTOMER_REQUIRED'));
  const ckey = customer ? customerKey(customer) : null;
  const phone = cleanPhone(input.phone);
  const sale = {
    uid: input.uid, ts: input.ts, date: input.date, time: input.time, items: input.items,
    totalC, cashC, changeC, paidC, balanceC, customer: customer || null, ckey, payments: [],
    method: input.method === 'qr' && balanceC === 0 ? 'qr' : 'cash', via: input.method === 'qr' && balanceC === 0 ? String(input.via || '').slice(0, 30) : '',
    payC0: paidC, returns: [], returnedC: 0, refundedC: 0,
    unpaid: status === 'ok' && balanceC > 0 ? 1 : 0, status,
  };
  return run(['sales', 'meta', 'customers', 'menu'], 'readwrite', async (t) => {
    const sales = t.objectStore('sales');
    const meta = t.objectStore('meta');
    const counter = await rq(meta.get('saleCounter'));
    const last = await new Promise((res, rej) => {
      const r = sales.openKeyCursor(null, 'prev');
      r.onsuccess = () => res(r.result ? r.result.key : 0);
      r.onerror = () => rej(r.error);
    });
    const no = Math.max(counter ? counter.value : 0, last) + 1;
    try {
      await rq(sales.add({ ...sale, no }), true);
    } catch (e) {
      if (e && e.name === 'ConstraintError') {
        const dup = await rq(sales.index('uid').get(sale.uid));
        return { duplicate: true, no: dup ? dup.no : null };
      }
      throw e;
    }
    await takeStock(t.objectStore('menu'), sale.items); // throws OUT_OF_STOCK: the whole sale is then cancelled, nothing is saved
    await rq(meta.put({ key: 'saleCounter', value: no }));
    if (ckey) {
      const store = t.objectStore('customers');
      const old = await rq(store.get(ckey));
      await rq(store.put({ ckey, name: customer, phone: phone || (old && old.phone) || '' }));
    }
    return { no, paidC, balanceC, changeC, customer: customer || null };
  });
}

// ---------- stock (Natitira) ----------
// Lowers the stock of counted foods. Nothing is changed if any food is sold out or short.
async function takeStock(menu, items) {
  const short = [];
  const rows = [];
  for (const it of items) {
    const row = await rq(menu.get(it.id));
    if (!row) continue; // food was removed from the menu: the sale still goes through
    const m = upgradeMenuItem(row);
    if (m.soldOut) short.push({ name: m.name, left: 0 });
    else if (m.stock != null && it.qty > m.stock) short.push({ name: m.name, left: m.stock });
    rows.push([m, it.qty]);
  }
  if (short.length) { const e = new Error('OUT_OF_STOCK'); e.items = short; throw e; }
  for (const [m, qty] of rows) if (m.stock != null) await rq(menu.put({ ...m, stock: m.stock - qty }));
}

// Gives stock back (void, or a refund the owner chose to put back). Foods that are no longer counted or no longer exist are skipped.
async function giveStock(menu, lines) {
  for (const it of lines) {
    const row = await rq(menu.get(it.id));
    if (!row) continue;
    const m = upgradeMenuItem(row);
    if (m.stock != null) await rq(menu.put({ ...m, stock: Math.min(MAX_STOCK, m.stock + it.qty) }));
  }
}

// { id, add } adds portions (starts counting if it was not counted). { id, set } sets the exact number (null = stop counting).
// Adding portions also clears "Ubos na".
export function adjustStock({ id, add, set }) {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const row = await rq(store.get(id));
    if (!row) throw new Error('NOT_FOUND');
    const m = upgradeMenuItem(row);
    let stock = m.stock;
    if (set !== undefined) {
      if (set !== null && (!Number.isInteger(set) || set < 0 || set > MAX_STOCK)) throw new Error('BAD_STOCK');
      stock = set;
    } else {
      if (!Number.isInteger(add) || add <= 0 || add > MAX_STOCK) throw new Error('BAD_STOCK');
      stock = Math.min(MAX_STOCK, (m.stock || 0) + add);
    }
    const out = { ...m, stock, soldOut: (stock != null && stock > 0) || (set === undefined) ? false : m.soldOut };
    await rq(store.put(out));
    return out;
  });
}

// "Ubos na" on or off for one food (for foods that are not counted, or to stop selling what is left).
export function setSoldOut(id, soldOut) {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const row = await rq(store.get(id));
    if (!row) throw new Error('NOT_FOUND');
    const out = { ...upgradeMenuItem(row), soldOut: !!soldOut };
    await rq(store.put(out));
    return out;
  });
}

// Hide/show a product on the Sell screen without deleting it or changing its sales history.
export function setMenuHidden(id, hidden) {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const row = await rq(store.get(id));
    if (!row) throw new Error('NOT_FOUND');
    const out = { ...upgradeMenuItem(row), hidden: !!hidden };
    await rq(store.put(out));
    return out;
  });
}

// One standard price for the meat ulam: ₱60 (the gulay stay ₱50). Runs once on a device that already has a menu.
// Only a food that is STILL at its old starter price is changed, so a price the owner typed is never touched.
const OLD_MEAT_PRICE = { sinigang: 7000, bulalo: 7000, nilaga: 7000, adobo: 7000, menudo: 7000, kaldereta: 8000, tinola: 7000 };
export function applyMeatPrice() {
  return run(['menu', 'meta'], 'readwrite', async (t) => {
    const meta = t.objectStore('meta');
    if (await rq(meta.get('meat60'))) return 0;
    const store = t.objectStore('menu');
    let n = 0;
    for (const m of await rq(store.getAll())) {
      const old = OLD_MEAT_PRICE[String(m.name).trim().toLowerCase()];
      if (old && m.priceC === old) { await rq(store.put({ ...m, priceC: 6000 })); n += 1; }
    }
    await rq(meta.put({ key: 'meat60', value: 1 }));
    return n;
  });
}

// Adds the usual karinderia foods and paninda that are not on the menu yet (matched by name). Returns how many were added.
export function addStarterItems() {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const all = await rq(store.getAll());
    const have = new Set(all.map((x) => x.name.toLowerCase()));
    let sort = Math.max(0, ...all.map((x) => x.sort));
    let n = 0;
    for (const [name, priceC, cat] of DEFAULT_MENU) {
      if (have.has(name.toLowerCase())) continue;
      sort += 1; n += 1;
      await rq(store.put({ id: 'm' + Date.now().toString(36) + n, name, priceC, costC: null, hidden: false, sort, cat, stock: null, soldOut: false }));
    }
    return n;
  });
}

// Money received later for utang. amountC is in centavos.
//   { saleNo, amountC, uid }  -> pays that one sale
//   { ckey,   amountC, uid }  -> pays that person's oldest unpaid sales first
// The same uid can only be saved once (a double tap cannot take the money twice).
// Returns { duplicate: true } or { who, owedBefore, owedAfter, applied: [{ no, amountC }] }.
// owedAfter = everything that person still owes after this payment (all their sales).
export function receivePayment({ saleNo, ckey, amountC, method = 'cash', uid }) {
  return run(['sales', 'payments', 'customers'], 'readwrite', async (t) => {
    const sales = t.objectStore('sales');
    const pays = t.objectStore('payments');
    if (await rq(pays.get(uid))) return { duplicate: true };
    if (!Number.isInteger(amountC) || amountC <= 0) throw new Error('BAD_AMOUNT');
    if (!['cash', 'qr'].includes(method)) throw new Error('BAD_METHOD');
    let targets;
    if (saleNo != null) {
      const s = await rq(sales.get(saleNo));
      targets = s ? [s] : [];
    } else {
      const open = await rq(sales.index('unpaid').getAll(1));
      targets = open.filter((s) => s.ckey === ckey).sort((a, b) => a.no - b.no);
    }
    targets = targets.filter((s) => s.status === 'ok' && s.balanceC > 0);
    const owedBefore = targets.reduce((sum, s) => sum + s.balanceC, 0);
    if (!targets.length || amountC > owedBefore) throw new Error('BAD_AMOUNT');
    const ts = Date.now();
    const { date, time } = localParts(ts);
    let left = amountC;
    const applied = [];
    for (const s of targets) {
      if (left <= 0) break;
      const pay = Math.min(left, s.balanceC);
      s.paidC += pay;
      s.balanceC -= pay;
      s.unpaid = s.balanceC > 0 ? 1 : 0;
      s.payments = [...(s.payments || []), { uid, ts, date, time, amountC: pay, method }];
      await rq(sales.put(s));
      applied.push({ no: s.no, amountC: pay });
      left -= pay;
    }
    const known = await rq(t.objectStore('customers').get(targets[0].ckey));
    const who = (known && known.name) || targets[0].customer; // the newest spelling of the name
    await rq(pays.add({ uid, ckey: targets[0].ckey, name: who, ts, date, time, amountC, method, applied }));
    // what this person still owes in total (even when only one sale was paid)
    const stillOpen = await rq(sales.index('unpaid').getAll(1));
    const owedAfter = stillOpen.filter((s) => s.ckey === targets[0].ckey).reduce((sum, s) => sum + s.balanceC, 0);
    return { who, owedBefore, owedAfter, applied };
  });
}

// Every sale that still owes money, oldest first.
export function getUnpaidSales() {
  return run(['sales'], 'readonly', async (t) => {
    const rows = await rq(t.objectStore('sales').index('unpaid').getAll(1));
    return rows.map(upgradeSale).sort((a, b) => a.no - b.no);
  });
}

export function getCustomers() {
  return run(['customers'], 'readonly', (t) => rq(t.objectStore('customers').getAll()));
}

// Payments received for utang, newest first. Pass a ckey to see one person's payments.
export function getPayments(ckey) {
  return run(['payments'], 'readonly', async (t) => {
    const store = t.objectStore('payments');
    const rows = ckey ? await rq(store.index('ckey').getAll(ckey)) : await rq(store.getAll());
    return rows.sort((a, b) => b.ts - a.ts);
  });
}

// from/to are "YYYY-MM-DD" (inclusive). No arguments = every sale. Newest first.
export function getSales(from, to) {
  return run(['sales'], 'readonly', async (t) => {
    const store = t.objectStore('sales');
    const rows = from && to
      ? await rq(store.index('date').getAll(IDBKeyRange.bound(from, to)))
      : await rq(store.getAll());
    return rows.map(upgradeSale).sort((a, b) => b.no - a.no);
  });
}

export function countSales() {
  return run(['sales'], 'readonly', (t) => rq(t.objectStore('sales').count()));
}

export function getMenu() {
  // One-time, conservative correction for the original starter Kanin item.
  // Only change the untouched starter price (₱45); never overwrite an owner's custom price.
  return run(['menu', 'meta'], 'readwrite', async (t) => {
    const meta = t.objectStore('meta');
    const marker = await rq(meta.get('starterKaninPrice15'));
    const store = t.objectStore('menu');
    if (!marker) {
      const starter = await rq(store.get('m2'));
      if (starter && starter.name === 'Kanin' && starter.priceC === 4500) {
        await rq(store.put({ ...starter, priceC: 1500 }));
      }
      await rq(meta.put({ key: 'starterKaninPrice15', value: true }));
    }

    // Add Crispy Fry once to existing installations without touching any existing/custom item.
    const crispyMarker = await rq(meta.get('starterCrispyFry25'));
    if (!crispyMarker) {
      const current = await rq(store.getAll());
      if (!current.some((item) => String(item.name || '').trim().toLowerCase() === 'crispy fry')) {
        const sort = Math.max(0, ...current.map((item) => Number(item.sort) || 0)) + 1;
        await rq(store.put({
          id: 'starter-crispy-fry',
          name: 'Crispy Fry',
          priceC: 2500,
          costC: null,
          hidden: false,
          sort,
          cat: 'ulam',
          stock: null,
          soldOut: false
        }));
      }
      await rq(meta.put({ key: 'starterCrispyFry25', value: true }));
    }


    // One-time starter menu expansion. Existing matching items are left completely untouched,
    // except the specifically requested category correction for Crispy Fry and starter gulay prices.
    const karinderiaMarker = await rq(meta.get('karinderiaMenu104'));
    if (!karinderiaMarker) {
      const current = await rq(store.getAll());
      const byName = new Map(current.map((item) => [String(item.name || '').trim().toLowerCase(), item]));
      let sort = Math.max(0, ...current.map((item) => Number(item.sort) || 0));
      const starter = [
        ['Regular Ulam',6000,'ulam'],['Adobong Manok',6000,'ulam'],['Adobong Baboy',6000,'ulam'],
        ['Fried Chicken',6000,'ulam'],['Chicken Afritada',6000,'ulam'],['Chicken Tinola',6000,'ulam'],
        ['Chicken Curry',6000,'ulam'],['Pork Menudo',6000,'ulam'],['Pork Adobo',6000,'ulam'],
        ['Pork Giniling',6000,'ulam'],['Pork Sinigang',6000,'ulam'],['Pork Nilaga',6000,'ulam'],
        ['Bulalo',6000,'ulam'],['Beef Caldereta',6000,'ulam'],['Beef Mechado',6000,'ulam'],
        ['Bistek Tagalog',6000,'ulam'],['Lechon Kawali',6000,'ulam'],['Pork BBQ',6000,'ulam'],
        ['Longganisa',6000,'ulam'],['Hotdog',6000,'ulam'],['Tocino',6000,'ulam'],
        ['Tapa',6000,'ulam'],['Fried Pork Chop',6000,'ulam'],['Dinuguan',6000,'ulam'],
        ['Paksiw na Pata',6000,'ulam'],['Pritong Isda',6000,'ulam'],['Paksiw na Isda',6000,'ulam'],
        ['Sinigang na Isda',6000,'ulam'],['Escabeche',6000,'ulam'],['Fried Tilapia',6000,'ulam'],
        ['Fried Galunggong',6000,'ulam'],['Sardinas with Egg',6000,'ulam'],
        ['Ginataang Isda',6000,'ulam'],['Adobong Pusit',6000,'ulam'],['Ginataang Hipon',6000,'ulam'],
        ['Ampalaya',4000,'gulay'],['Talong',4000,'gulay'],['Sitaw',4000,'gulay'],
        ['Kalabasa',4000,'gulay'],['Okra',4000,'gulay'],['Pechay',4000,'gulay'],
        ['Kangkong',4000,'gulay'],['Repolyo',4000,'gulay'],['Sayote',4000,'gulay'],
        ['Upo',4000,'gulay'],['Patola',4000,'gulay'],['Malunggay',4000,'gulay'],
        ['Mustasa',4000,'gulay'],['Baguio Beans',4000,'gulay'],['Carrots',4000,'gulay'],
        ['Gabi',4000,'gulay'],['Labong',4000,'gulay'],['Labanos',4000,'gulay'],
        ['Sigarilyas',4000,'gulay'],['Bataw',4000,'gulay'],['Kamote Tops',4000,'gulay'],
        ['Ginisang Gulay',4000,'gulay'],['Pinakbet',4000,'gulay'],['Chopsuey',4000,'gulay'],
        ['Ginisang Ampalaya',4000,'gulay'],['Ginisang Pechay',4000,'gulay'],
        ['Ginisang Repolyo',4000,'gulay'],['Ginisang Sitaw',4000,'gulay'],
        ['Tortang Talong',4000,'gulay'],['Ginataang Kalabasa at Sitaw',4000,'gulay'],
        ['Laing',4000,'gulay'],['Monggo',4000,'gulay'],['Ginisang Sayote',4000,'gulay'],
        ['Kanin',1500,'kanin'],['Sinangag',2500,'kanin'],
        ['Softdrink Mismo',2000,'inumin'],['Bottled Softdrink',2500,'inumin'],
        ['Tubig',1000,'inumin'],['Iced Tea',1500,'inumin'],['Kape (Tasa)',1500,'inumin'],
        ['Juice',1500,'inumin'],['Bottled Water',1500,'inumin'],
        ['Itlog',1000,'paninda'],['Mantika (Tingi)',1000,'paninda'],
        ['Mantika (1 Litro)',10000,'paninda'],['Toyo (Tingi)',500,'paninda'],
        ['Toyo (Bote)',2500,'paninda'],['Suka (Tingi)',500,'paninda'],
        ['Suka (Bote)',2000,'paninda'],['Ketchup (Tingi)',500,'paninda'],
        ['Ketchup (Bote)',2500,'paninda'],['Patis (Tingi)',500,'paninda'],
        ['Asin',200,'paninda'],['Asukal (Tingi)',500,'paninda'],
        ['Kape Sachet',1000,'paninda'],['Instant Noodles',1500,'paninda'],
        ['Crispy Fry',2500,'iba'],['Seasoning',500,'iba'],['All-purpose Seasoning',500,'iba'],
        ['Magic Sarap',500,'iba'],['Sinigang Mix',1000,'iba'],['Adobo Seasoning',1000,'iba'],
        ['Curry Powder',1000,'iba'],['Ground Black Pepper',500,'iba'],['Garlic Powder',500,'iba'],
        ['Onion Powder',500,'iba'],['Chicken Bouillon Cube',500,'iba'],
        ['Beef Bouillon Cube',500,'iba'],['Annatto Powder',500,'iba']
      ];
      for (const [name, priceC, cat] of starter) {
        const key = name.trim().toLowerCase();
        const existing = byName.get(key);
        if (existing) {
          if (key === 'crispy fry' && existing.cat !== 'iba') {
            await rq(store.put({ ...existing, cat: 'iba' }));
          } else if (['ginisang gulay','pinakbet'].includes(key) && existing.priceC === 5000) {
            await rq(store.put({ ...existing, priceC: 4000, cat: 'gulay' }));
          } else if (['ginisang gulay','pinakbet'].includes(key) && existing.cat !== 'gulay') {
            await rq(store.put({ ...existing, cat: 'gulay' }));
          }
          continue;
        }
        sort += 1;
        const row = { id: 'starter-karinderya-' + key.replace(/[^a-z0-9]+/g, '-'), name, priceC, costC: null, hidden: false, sort, cat, stock: null, soldOut: false };
        await rq(store.put(row));
        byName.set(key, row);
      }
      // Correct the legacy starter coffee casing only by adding the requested display name if absent;
      // existing coffee records and their prices are intentionally preserved.
      await rq(meta.put({ key: 'karinderiaMenu104', value: true }));
    }

    // One-time: hide raw individual vegetables from the Sell screen.
    // They remain in Products and can be shown again at any time. Never delete menu rows.
    const rawVegMarker = await rq(meta.get('hideRawVegetablesFromSellV1'));
    if (!rawVegMarker) {
      const rawVegetables = new Set([
        'ampalaya', 'talong', 'sitaw', 'kalabasa', 'okra', 'pechay', 'kangkong',
        'repolyo', 'sayote', 'upo', 'patola', 'malunggay', 'mustasa', 'baguio beans',
        'carrots', 'gabi', 'labong', 'labanos', 'sigarilyas', 'bataw', 'kamote tops'
      ]);
      const current = await rq(store.getAll());
      for (const item of current) {
        const name = String(item.name || '').trim().toLowerCase();
        if (item.cat === 'gulay' && rawVegetables.has(name) && !item.hidden) {
          await rq(store.put({ ...item, hidden: true }));
        }
      }
      await rq(meta.put({ key: 'hideRawVegetablesFromSellV1', value: true }));
    }

    const rows = (await rq(store.getAll())).map(upgradeMenuItem);
    return rows.sort((a, b) => a.sort - b.sort);
  });
}

export function getMeta(key) {
  return run(['meta'], 'readonly', async (t) => {
    const row = await rq(t.objectStore('meta').get(key));
    return row ? row.value : undefined;
  });
}

export function delMeta(key) {
  return run(['meta'], 'readwrite', (t) => rq(t.objectStore('meta').delete(key)));
}
export function setMeta(key, value) {
  return run(['meta'], 'readwrite', (t) => rq(t.objectStore('meta').put({ key, value })));
}


// Infer a legacy sale's tender only when its entire saved collection history is one known method.
// Mixed or incomplete histories are intentionally not guessed.
export function inferLegacySaleTenderMethod(sale) {
  const methods = new Set();
  const initial = Math.max(0, sale.payC0 || 0);
  if (initial > 0) methods.add(['cash', 'qr'].includes(sale.method) ? sale.method : 'unknown');
  for (const p of (sale.payments || [])) {
    if (!(p.amountC > 0)) continue;
    methods.add(['cash', 'qr'].includes(p.method) ? p.method : 'unknown');
  }
  return methods.size === 1 && (methods.has('cash') || methods.has('qr')) ? [...methods][0] : null;
}

// Allocate an actual refund proportionally across the remaining tender components.
// All values are integer centavos; any rounding centavo is assigned by largest remainder.
export function refundTenderSplit(sale, refundC) {
  let ambiguousPrior = false;
  const prior = (sale.returns || []).reduce((a, r) => {
    if (Number.isInteger(r.cashRefundC) || Number.isInteger(r.qrRefundC) || Number.isInteger(r.unclassifiedRefundC)) {
      const cash = r.cashRefundC || 0; const qr = r.qrRefundC || 0; const unknown = r.unclassifiedRefundC || 0;
      if (cash + qr + unknown === (r.refundC || 0)) { a.cash += cash; a.qr += qr; a.unknown += unknown; }
      else { a.unknown += r.refundC || 0; ambiguousPrior = true; }
    } else {
      const method = inferLegacySaleTenderMethod(sale);
      if (method) a[method] += r.refundC || 0;
      else { a.unknown += r.refundC || 0; ambiguousPrior = true; }
    }
    return a;
  }, { cash: 0, qr: 0, unknown: 0 });
  const initial = Math.max(0, sale.payC0 || 0);
  const gross = {
    cash: sale.method === 'cash' ? initial : 0,
    qr: sale.method === 'qr' ? initial : 0,
    unknown: ['cash', 'qr'].includes(sale.method) ? 0 : initial,
  };
  for (const p of (sale.payments || [])) {
    if (p.method === 'cash') gross.cash += Math.max(0, p.amountC || 0);
    else if (p.method === 'qr') gross.qr += Math.max(0, p.amountC || 0);
    else gross.unknown += Math.max(0, p.amountC || 0);
  }
  const parts = ambiguousPrior
    ? { cash: 0, qr: 0, unknown: Math.max(0, gross.cash + gross.qr + gross.unknown - prior.cash - prior.qr - prior.unknown) }
    : {
        cash: Math.max(0, gross.cash - prior.cash),
        qr: Math.max(0, gross.qr - prior.qr),
        unknown: Math.max(0, gross.unknown - prior.unknown),
      };
  const available = parts.cash + parts.qr + parts.unknown;
  const amount = Math.max(0, refundC);
  if (!amount) return { cashRefundC: 0, qrRefundC: 0, unclassifiedRefundC: 0 };
  // Allocate only against documented remaining tender. Any excess (or a refund
  // with no traceable original tender) stays Unclassified instead of being guessed.
  const allocatable = Math.min(amount, available);
  if (!available) return { cashRefundC: 0, qrRefundC: 0, unclassifiedRefundC: amount };
  const raw = ['cash', 'qr', 'unknown'].map((k) => ({ key: k, exact: allocatable * parts[k] / available }));
  const out = Object.fromEntries(raw.map(x => [x.key, Math.floor(x.exact)]));
  const remainder = allocatable - Object.values(out).reduce((a, b) => a + b, 0);
  raw.sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)));
  for (let i = 0; i < remainder; i++) out[raw[i % raw.length].key]++;
  out.unknown += amount - allocatable;
  return { cashRefundC: out.cash, qrRefundC: out.qr, unclassifiedRefundC: out.unknown };
}

// ---------- refunds and void ----------

// Refund some items of a sale. picks: [{ id, qty }]. reason is required.
// The value first reduces what the customer still owes; only extra paid money is handed back (see planReturn).
// The same uid can only be saved once. Returns { duplicate: true } or { refundC, valueC, owedAfterC, debtCutC, no }.
export function returnItems({ saleNo, picks, reason, uid, restock = false }) {
  const why = String(reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!why) return Promise.reject(new Error('REASON_REQUIRED'));
  return run(['sales', 'refunds', 'menu'], 'readwrite', async (t) => {
    const sales = t.objectStore('sales');
    const refunds = t.objectStore('refunds');
    if (await rq(refunds.get(uid))) return { duplicate: true };
    const raw = await rq(sales.get(saleNo));
    const sale = raw ? upgradeSale(raw) : null;
    if (!sale || sale.status !== 'ok') throw new Error('NOT_ALLOWED');
    const plan = planReturn(sale, picks);
    const tender = refundTenderSplit(sale, plan.refundC);
    const ts = Date.now();
    const { date, time } = localParts(ts);
    sale.returnedC += plan.valueC;
    sale.paidC -= plan.refundC;
    sale.refundedC += plan.refundC;
    sale.balanceC = plan.owedAfterC;
    sale.unpaid = sale.balanceC > 0 ? 1 : 0;
    sale.returns = [...sale.returns, { uid, ts, date, time, items: plan.lines, valueC: plan.valueC, refundC: plan.refundC, ...tender, reason: why, restock: !!restock }];
    await rq(sales.put(sale));
    if (restock) await giveStock(t.objectStore('menu'), plan.lines);
    await rq(refunds.add({ uid, kind: 'return', saleNo, customer: sale.customer, method: null, ...tender, ts, date, time, items: plan.lines, valueC: plan.valueC, costC: plan.costC, refundC: plan.refundC, reason: why }));
    return { no: saleNo, refundC: plan.refundC, valueC: plan.valueC, owedAfterC: plan.owedAfterC, debtCutC: plan.debtCutC };
  });
}

// Cancel a whole sale. It stays in Talaan, marked Na-void, and is left out of every total.
// A sale that already has a refund cannot be voided (same as AnyJuanPOS). Money received so far is handed back.
// Returns { duplicate: true } or { no, refundC }.
export function voidSale({ saleNo, reason, uid }) {
  const why = String(reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!why) return Promise.reject(new Error('REASON_REQUIRED'));
  return run(['sales', 'refunds', 'menu'], 'readwrite', async (t) => {
    const sales = t.objectStore('sales');
    const refunds = t.objectStore('refunds');
    if (await rq(refunds.get(uid))) return { duplicate: true };
    const raw = await rq(sales.get(saleNo));
    const sale = raw ? upgradeSale(raw) : null;
    if (!sale || sale.status !== 'ok') throw new Error('NOT_ALLOWED');
    if (sale.returnedC > 0) throw new Error('HAS_RETURNS');
    const ts = Date.now();
    const { date, time } = localParts(ts);
    const refundC = sale.paidC;
    const tender = refundTenderSplit(sale, refundC);
    sale.status = 'cancelled';
    sale.voidReason = why;
    sale.voidTs = ts;
    sale.voidRefundC = refundC;
    sale.refundedC += refundC;
    sale.paidC = 0;
    sale.balanceC = 0;
    sale.unpaid = 0;
    await rq(sales.put(sale));
    await giveStock(t.objectStore('menu'), sale.items); // a cancelled sale: the food was not really sold
    await rq(refunds.add({ uid, kind: 'void', saleNo, customer: sale.customer, method: null, ...tender, ts, date, time, items: [], valueC: 0, costC: 0, refundC, reason: why }));
    return { no: saleNo, refundC };
  });
}

export function getRefunds(from, to) {
  return run(['refunds', 'sales'], 'readonly', async (t) => {
    const store = t.objectStore('refunds');
    const rows = from && to ? await rq(store.index('date').getAll(IDBKeyRange.bound(from, to))) : await rq(store.getAll());
    // Older refund rows predate the method field. Resolve their original tender
    // from the saved sale, including sales outside the selected report period.
    const sales = t.objectStore('sales');
    const methods = new Map();
    return Promise.all(rows.map(async (r) => {
      if (r.method) return r;
      if (!methods.has(r.saleNo)) methods.set(r.saleNo, rq(sales.get(r.saleNo)).then((s) => s ? inferLegacySaleTenderMethod(upgradeSale(s)) : null));
      return { ...r, method: await methods.get(r.saleNo) };
    }));
  });
}

// ---------- utang payments in a period (for Buod) ----------
export function getPaymentsBetween(from, to) {
  return run(['payments'], 'readonly', (t) => rq(t.objectStore('payments').index('date').getAll(IDBKeyRange.bound(from, to))));
}

// ---------- expenses ----------
// { id, category, amountC, date, note, ts }
export function getExpenses(from, to) {
  return run(['expenses'], 'readonly', async (t) => {
    const store = t.objectStore('expenses');
    const rows = from && to ? await rq(store.index('date').getAll(IDBKeyRange.bound(from, to))) : await rq(store.getAll());
    return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.ts - a.ts));
  });
}

export function saveExpense(e) {
  if (!EXPENSE_CATS.includes(e.category)) return Promise.reject(new Error('BAD_CATEGORY'));
  if (!Number.isInteger(e.amountC) || e.amountC <= 0) return Promise.reject(new Error('BAD_AMOUNT'));
  if (!isYmd(e.date)) return Promise.reject(new Error('BAD_DATE'));
  const row = { id: e.id, category: e.category, amountC: e.amountC, date: e.date, note: String(e.note ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100), ts: e.ts || Date.now() };
  return run(['expenses'], 'readwrite', async (t) => { await rq(t.objectStore('expenses').put(row)); return row; });
}

export function deleteExpense(id) {
  return run(['expenses'], 'readwrite', (t) => rq(t.objectStore('expenses').delete(id)));
}

// ---------- menu ----------
// { id, name, priceC, costC (null = not set), hidden, sort, cat, stock (null = not counted), soldOut }
const MAX_STOCK = 9999;
function cleanMenuItem(m) {
  const name = String(m.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!name) throw new Error('NEED_NAME');
  if (!Number.isInteger(m.priceC) || m.priceC <= 0 || m.priceC > 99999999) throw new Error('BAD_PRICE');
  if (m.costC != null && (!Number.isInteger(m.costC) || m.costC < 0 || m.costC > 99999999)) throw new Error('BAD_COST');
  if (m.stock !== undefined && m.stock !== null && (!Number.isInteger(m.stock) || m.stock < 0 || m.stock > MAX_STOCK)) throw new Error('BAD_STOCK');
  const cat = FOOD_CATS.includes(m.cat) ? m.cat : guessCat(name);
  return { id: m.id, name, priceC: m.priceC, costC: m.costC ?? null, hidden: !!m.hidden, sort: m.sort, cat, stock: m.stock, soldOut: !!m.soldOut };
}

export function saveMenuItem(m) {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const row = cleanMenuItem(m);
    const all = await rq(store.getAll());
    if (all.some((x) => x.id !== row.id && x.name.toLowerCase() === row.name.toLowerCase())) throw new Error('DUP_NAME');
    if (!all.some((x) => x.id === row.id)) row.sort = Math.max(0, ...all.map((x) => x.sort)) + 1; // new items go to the end
    else if (row.sort == null) row.sort = all.find((x) => x.id === row.id).sort;
    const old = all.find((x) => x.id === row.id);
    if (row.stock === undefined) row.stock = old && old.stock !== undefined ? old.stock : null; // not given = keep what is saved
    await rq(store.put(row));
    return row;
  });
}

export function deleteMenuItem(id) {
  return run(['menu'], 'readwrite', (t) => rq(t.objectStore('menu').delete(id)));
}

// Moves one item up (-1) or down (+1) by swapping its place with the neighbour.
export function moveMenuItem(id, dir) {
  return run(['menu'], 'readwrite', async (t) => {
    const store = t.objectStore('menu');
    const all = (await rq(store.getAll())).sort((a, b) => a.sort - b.sort);
    const i = all.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= all.length) return false;
    [all[i].sort, all[j].sort] = [all[j].sort, all[i].sort];
    await rq(store.put(all[i])); await rq(store.put(all[j]));
    return true;
  });
}

// ---------- backup, restore, reset ----------
const ALL_STORES = ['sales', 'menu', 'expenses', 'customers', 'payments', 'refunds', 'meta'];

export function getSale(no) {
  return run(['sales'], 'readonly', async (t) => {
    const row = await rq(t.objectStore('sales').get(no));
    return row ? upgradeSale(row) : null;
  });
}

// Everything the owner would miss, in one read (one consistent snapshot). The PIN is left out on purpose.
export function exportAll() {
  return run([...DATA_STORES, 'meta'], 'readonly', async (t) => {
    const stores = {};
    for (const n of DATA_STORES) stores[n] = await rq(t.objectStore(n).getAll());
    const meta = {};
    for (const k of SAVED_META) { const row = await rq(t.objectStore('meta').get(k)); if (row) meta[k] = row.value; }
    return { stores, meta };
  });
}

// Replaces ALL data with a backup that checkBackup() already accepted. One transaction: if anything fails, nothing changes.
export function importAll({ stores, meta }) {
  return run(ALL_STORES, 'readwrite', async (t) => {
    for (const n of DATA_STORES) {
      const store = t.objectStore(n);
      await rq(store.clear());
      for (const row of stores[n]) {
        const clean = n === 'menu' ? upgradeMenuItem(row) : n === 'sales' ? upgradeSale(row) : row;
        await rq(store.put(clean));
      }
    }
    const m = t.objectStore('meta');
    for (const k of SAVED_META) { await rq(m.delete(k)); if (k in meta) await rq(m.put({ key: k, value: meta[k] })); }
    // the sale counter must never be behind the biggest sale number
    const top = Math.max(0, ...stores.sales.map((r) => r.no));
    const c = await rq(m.get('saleCounter'));
    if (!c || c.value < top) await rq(m.put({ key: 'saleCounter', value: top }));
    await rq(m.put({ key: 'lastBackup', value: Date.now() }));
  });
}

// Wipes sales, gastos, utang, payments, refunds and the menu (the starter menu comes back). Keeps the PIN and the language.
export function resetAll() {
  return run(ALL_STORES, 'readwrite', async (t) => {
    for (const n of DATA_STORES) await rq(t.objectStore(n).clear());
    seedMenu(t.objectStore('menu'));
    const m = t.objectStore('meta');
    for (const k of ['saleCounter', 'print', 'qr', 'lastBackup']) await rq(m.delete(k));
    await rq(m.put({ key: 'installedAt', value: Date.now() }));
  });
}
