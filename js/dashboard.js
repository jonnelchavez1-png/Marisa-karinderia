// BUOD (dashboard): one big Benta number, a few supporting numbers, then folded sections (graphs, per-food table, gastos, utang).
import { h, openSheet, closeTopSheet, toast } from './ui.js';
import { icon } from './icons.js';
import { reportSwitch } from './reportnav.js';
import { safePrint, summaryNode, owedNode, statementNode } from './print.js';
import { fmt, plain } from './money.js';
import { getUnpaidSales, getCustomers, getPayments, getSales, getRefunds, getPaymentsBetween, getExpenses, getMenu, localParts } from './db.js';
import { groupUnpaid, sortGroups, daysOld, reminderText } from './sales.js';
import { computeStats, salesSeries, topFoods, expensesByCategory } from './stats.js';
import { columnChart, barList } from './charts.js';
import { foodState } from './sales.js';
import { periodRange, isYmd } from './dates.js';
import { openReceive } from './receive.js';
import { openExpenseEditor } from './expenses.js';
import { paymentsToCsv, expensesToCsv, downloadText, safeCell } from './csv.js';
import { niceDate, niceTime } from './records.js';
import { T } from './text.js';

let query = '';
let sort = 'biggest';
let period = 'today';
const custom = { from: '', to: '' };

const SEGMENTS = ['today', 'week', 'month', 'year'];
const openState = {}; // which folded sections are open (kept while the page redraws)

export async function renderDashboard(root) {
  const today = localParts(Date.now()).date;
  const refresh = () => renderDashboard(root);
  const rng = periodRange(period, today, custom);
  const badRange = period === 'custom' && isYmd(custom.from) && isYmd(custom.to) && custom.from > custom.to;
  const from = rng.from; const to = rng.to;

  const [unpaid, customers, menu] = await Promise.all([getUnpaidSales(), getCustomers(), getMenu()]);
  const all = groupUnpaid(unpaid, customers);
  const [sales, refunds, pays, expenses] = badRange ? [[], [], [], []] : await Promise.all([
    getSales(from, to), getRefunds(from, to), getPaymentsBetween(from, to), getExpenses(from, to)]);
  const st = computeStats({ sales, refunds, payments: pays, expenses, menu, owedNowC: all.total });

  // ----- date row: Ngayon | Linggo | Buwan | Taon, and a calendar button for Kahapon or any dates -----
  const segs = h('div', { class: 'segmented', role: 'group', 'aria-label': T.dash.segLabel }, SEGMENTS.map((p) =>
    h('button', { class: 'seg-btn' + (period === p ? ' on' : ''), type: 'button', 'data-period': p, 'aria-pressed': String(period === p),
      onclick: () => { period = p; refresh(); } }, T.dash.seg[p])));
  const calOn = period === 'yesterday' || period === 'custom';
  const calBtn = h('button', { class: 'cal-btn' + (calOn ? ' on' : ''), type: 'button', id: 'pick-date', 'aria-label': T.dash.calendar, 'aria-pressed': String(calOn),
    onclick: () => openDatePicker() }, icon('calendar', 22));
  const dateBar = h('div', { class: 'datebar' }, segs, calBtn);

  function openDatePicker() {
    const fromIn = h('input', { type: 'date', class: 'date-input', id: 'd-from', max: today, value: from });
    const toIn = h('input', { type: 'date', class: 'date-input', id: 'd-to', max: today, value: to });
    const err = h('p', { class: 'note bad', role: 'alert', hidden: true }, T.dash.badRange);
    const choose = (p) => { period = p; closeTopSheet(); refresh(); };
    openSheet(
      h('div', { class: 'sheet-body stack' },
        h('div', { class: 'row between' }, h('h2', null, T.dash.pickTitle), h('button', { class: 'btn secondary small', type: 'button', onclick: closeTopSheet }, T.common.close)),
        h('div', { class: 'row wrap' }, h('button', { class: 'chip' + (period === 'yesterday' ? ' on' : ''), type: 'button', 'data-period': 'yesterday', onclick: () => choose('yesterday') }, T.dash.filters.yesterday)),
        h('div', { class: 'row wrap dates' },
          h('label', { class: 'field' }, h('span', { class: 'label' }, T.dash.from), fromIn),
          h('label', { class: 'field' }, h('span', { class: 'label' }, T.dash.to), toIn)),
        err,
        h('button', { class: 'btn big wide', type: 'button', id: 'd-apply', onclick: () => {
          if (!isYmd(fromIn.value) || !isYmd(toIn.value)) return;
          if (fromIn.value > toIn.value) { err.hidden = false; return; }
          custom.from = fromIn.value; custom.to = toIn.value;
          choose('custom');
        } }, T.dash.apply)),
      { label: T.dash.pickTitle });
  }
  const when = from === to ? niceDate(from) : `${niceDate(from)} – ${niceDate(to)}`;

  // ----- numbers: Benta is the big one; the rest are quiet rows -----
  const C = T.dash.cards; const Hn = T.dash.hints;
  const profitTxt = st.profitC == null ? T.dash.incomplete : fmt(st.profitC);
  const netTxt = st.netC == null ? T.dash.incomplete : fmt(st.netC);
  const mini = (id, label, value) => h('div', { class: 'stat mini', 'data-card': id }, h('span', { class: 'stat-label' }, label), h('strong', { class: 'stat-val num' }, value));
  const hero = h('div', { class: 'stat hero', 'data-card': 'sales' },
    h('span', { class: 'stat-label' }, C.sales),
    h('strong', { class: 'stat-val num' }, fmt(st.salesC)),
    h('small', { class: 'muted' }, Hn.sales),
    h('div', { class: 'hero-sub' }, mini('count', C.count, String(st.count)), mini('items', C.items, String(st.items))));
  const metric = (id, label, value, hint, cls = '') => h('div', { class: 'stat metric ' + cls, 'data-card': id },
    h('span', { class: 'metric-name' }, h('span', { class: 'stat-label' }, label), hint ? h('small', { class: 'muted' }, hint) : null),
    h('strong', { class: 'stat-val num' }, value));
  const cards = h('div', { class: 'metrics' },
    metric('cash', C.cash, fmt(st.cashC), Hn.cash),
    st.qrC > 0 ? metric('qr', C.qr, fmt(st.qrC), Hn.qr) : null,
    metric('expenses', C.expenses, fmt(st.expensesC), ''),
    metric('profit', C.profit, profitTxt, Hn.profit, st.profitC == null ? 'incomplete' : st.profitC < 0 ? 'neg' : ''),
    metric('net', C.net, netTxt, Hn.net, st.netC == null ? 'incomplete' : st.netC < 0 ? 'neg' : ''),
    metric('owed', C.owed, fmt(all.total), Hn.owed, all.total > 0 ? 'owed' : ''));

  const notes = [];
  if (badRange) notes.push(h('p', { class: 'note bad', role: 'alert' }, T.dash.badRange));
  else if (!st.complete && st.noSalesYet === false) notes.push(h('p', { class: 'note' }, st.anyCostSet ? T.dash.missingCosts(st.missing.join(', ')) : T.dash.noCosts));
  if (!badRange && st.complete) notes.push(h('p', { class: 'note muted' }, T.dash.netNote));

  // ----- graphs -----
  const shortDay = (ymd) => { const [y, m, dd] = ymd.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString(T.locale, { month: 'short', day: 'numeric' }); };
  const series = salesSeries({ sales, refunds, from, to });
  const every = Math.max(1, Math.ceil(series.points.length / 6)); // about 6 labels under the bars
  const trendPoints = series.points.map((p, i) => {
    let label = ''; let full = '';
    if (series.kind === 'hour') { full = T.dash.chartHourLabel(p.key); label = i % every === 0 ? String(p.key % 12 || 12) + (p.key < 12 ? 'a' : 'p') : ''; }
    else if (series.kind === 'day') { full = niceDate(p.key); label = i % every === 0 ? String(parseInt(p.key.slice(8), 10)) : ''; }
    else if (series.kind === 'week') { full = shortDay(p.key); label = i % every === 0 ? shortDay(p.key) : ''; }
    else { const [yy, mm] = p.key.split('-').map(Number); full = new Date(yy, mm - 1, 1).toLocaleDateString(T.locale, { month: 'long', year: 'numeric' }); label = i % every === 0 ? new Date(yy, mm - 1, 1).toLocaleDateString(T.locale, { month: 'short' }) : ''; }
    return { ...p, label, full };
  });
  const trendTitle = { hour: T.dash.chartHour, day: T.dash.chartDay, week: T.dash.chartWeek, month: T.dash.chartMonth }[series.kind];
  const graphs = badRange ? null : h('div', { class: 'charts' },
    columnChart({ title: trendTitle, points: trendPoints, id: 'chart-trend' }),
    barList({ title: T.dash.chartTop, id: 'chart-top', rows: topFoods(st.rows).map((r) => ({ key: r.id, label: r.name, value: r.qty, valueText: T.dash.chartTopUnit(r.qty), note: fmt(r.salesC) })) }),
    barList({ title: T.dash.chartExp, id: 'chart-exp', tone: 'amber', rows: expensesByCategory(expenses).map((e) => ({ key: e.category, label: T.exp.cats[e.category] || e.category, value: e.amountC, valueText: fmt(e.amountC) })) }));

  // ----- foods that are running out (now, not only in this period) -----
  const lowFoods = menu.filter((m) => !m.hidden && foodState(m) !== 'ok');
  const stockBody = h('div', { id: 'stock-alert' },
    lowFoods.length ? h('div', { class: 'hbars' }, lowFoods.map((m) => h('div', { class: 'kv', 'data-id': m.id },
      h('span', null, m.name), foodState(m) === 'out' ? h('span', { class: 'tag out' }, T.dash.stockOut) : h('span', { class: 'tag low' }, T.dash.stockLow(m.stock)))))
      : h('p', { class: 'muted' }, T.dash.stockNone));

  // ----- per food -----
  const table = st.rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', null, h('tr', null, [T.dash.colFood, T.dash.colQty, T.dash.colSales, T.dash.colCost, T.dash.colProfit].map((x, i) => h('th', { class: i ? 'r' : '' }, x)))),
    h('tbody', null, st.rows.map((r) => h('tr', { 'data-food': r.name },
      h('td', null, r.name), h('td', { class: 'r num' }, String(r.qty)), h('td', { class: 'r num' }, fmt(r.salesC)),
      h('td', { class: 'r num' }, r.costC == null ? '—' : fmt(r.costC)), h('td', { class: 'r num' }, r.profitC == null ? '—' : fmt(r.profitC))))))) : h('p', { class: 'empty-state' }, T.dash.noSales);

  // ----- expenses -----
  const expList = expenses.length ? h('div', { class: 'exp-list' }, expenses.map((e) =>
    h('button', { class: 'exp-row', type: 'button', 'data-id': e.id, onclick: () => openExpenseEditor({ expense: e, onDone: refresh }) },
      h('span', { class: 'exp-main' }, h('strong', null, T.exp.cats[e.category]), h('small', { class: 'muted' }, niceDate(e.date) + (e.note ? ' · ' + e.note : ''))),
      h('strong', { class: 'num' }, fmt(e.amountC))))) : h('p', { class: 'empty-state' }, T.exp.none);

  function csvExpenses() {
    if (!expenses.length) { toast(T.records.nothingToDownload, 'bad'); return; }
    downloadText(`marisa-gastos-${from}${from === to ? '' : '_' + to}.csv`, expensesToCsv(expenses));
    toast(T.records.downloaded, 'ok');
  }

  // ----- utang -----
  const list = h('div', { class: 'debt-list' });
  const paintList = () => {
    const qq = query.trim().toLowerCase();
    const rows = sortGroups(all.groups, sort).filter((g) => !qq || g.name.toLowerCase().includes(qq) || (g.phone || '').includes(qq));
    list.replaceChildren(...(rows.length ? rows.map((g) => debtRow(g, today, refresh))
      : [h('p', { class: 'empty-state' }, all.groups.length ? T.dash.noMatch : T.dash.none)]));
  };
  const search = h('input', { type: 'search', class: 'text-input', 'aria-label': T.dash.search, placeholder: T.dash.search, value: query,
    oninput: (e) => { query = e.target.value; paintList(); } });
  const sorter = h('select', { class: 'text-input', 'aria-label': T.dash.sortLabel, onchange: (e) => { sort = e.target.value; paintList(); } },
    [['biggest', T.dash.sortBiggest], ['oldest', T.dash.sortOldest], ['name', T.dash.sortName]].map(([v, t]) => h('option', { value: v, selected: v === sort }, t)));

  function csvOwed() {
    const header = T.csv.owed;
    const rows = sortGroups(all.groups, sort).map((g) => [safeCell(g.name), plain(g.total), g.count, g.oldest, safeCell(g.phone)].join(','));
    downloadText(`marisa-may-utang-${today}.csv`, '﻿' + [header.map(safeCell).join(','), ...rows].join('\r\n') + '\r\n');
    toast(T.records.downloaded, 'ok');
  }
  async function csvPayments() {
    const rowsAll = await getPayments();
    if (!rowsAll.length) { toast(T.records.nothingToDownload, 'bad'); return; }
    downloadText(`marisa-mga-bayad-${today}.csv`, paymentsToCsv(rowsAll));
    toast(T.records.downloaded, 'ok');
  }

  // folded section: a tap on the title opens it (works without scripts too)
  function fold(id, title, right, body, cls = '') {
    const d = h('details', { class: 'acc ' + cls, id: 'acc-' + id },
      h('summary', { class: 'acc-sum' }, h('span', { class: 'acc-title' }, title), right ? h('span', { class: 'acc-right num' }, right) : null, icon('chevron', 20)),
      h('div', { class: 'acc-body' }, body));
    d.open = !!openState[id];
    d.addEventListener('toggle', () => { openState[id] = d.open; });
    return d;
  }

  const stockRight = lowFoods.length ? T.dash.alertSummary(lowFoods.length) : '';
  root.replaceChildren(h('section', { class: 'page report' },
    reportSwitch('dashboard'),
    dateBar,
    h('div', { class: 'row between period-row' },
      h('p', { class: 'period-label', role: 'status' }, h('span', { class: 'muted' }, T.dash.periodLabel + ': '), h('strong', null, when)),
      h('button', { class: 'btn secondary small', type: 'button', id: 'print-summary', onclick: () => safePrint((cfg) => summaryNode({ st, owedC: all.total, label: when }, cfg)) }, icon('print', 20), T.print.printSummary)),
    hero, cards, ...notes,
    h('div', { class: 'folds' },
      fold('stock', T.dash.stockTitle, stockRight, stockBody, lowFoods.length ? 'alert' : ''),
      graphs ? fold('graphs', T.dash.graphsTitle, '', graphs) : null,
      fold('foods', T.dash.perFood, '', table),
      fold('expenses', T.exp.title, fmt(st.expensesC), [
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn small', type: 'button', id: 'add-expense', onclick: () => openExpenseEditor({ date: from === to ? from : today, onDone: refresh }) }, T.exp.add),
          h('button', { class: 'btn secondary small', type: 'button', onclick: csvExpenses }, T.dash.csvExpenses)),
        h('div', { class: 'kv total-line' }, h('span', null, T.exp.total), h('strong', { class: 'num' }, fmt(st.expensesC))),
        expList]),
      fold('utang', T.dash.utangTitle, all.total > 0 ? fmt(all.total) : '', [
        h('div', { class: 'utang-total' },
          h('div', null, h('span', { class: 'muted' }, T.dash.totalOwed), h('div', { class: 'big-num num', id: 'owed-total' }, fmt(all.total))),
          h('div', { class: 'right' }, h('strong', null, T.dash.people(all.groups.length)), h('div', { class: 'muted' }, T.dash.salesCount(all.count)))),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn secondary small', type: 'button', onclick: csvOwed, disabled: !all.groups.length }, T.dash.csvOwed),
          h('button', { class: 'btn secondary small', type: 'button', id: 'print-owed', disabled: !all.groups.length, onclick: () => safePrint((cfg) => owedNode({ groups: all.groups, total: all.total, today }, cfg)) }, icon('print', 20), T.print.printOwed),
          h('button', { class: 'btn secondary small', type: 'button', onclick: csvPayments }, T.dash.csvPayments)),
        all.groups.length > 1 ? h('div', { class: 'row wrap tools' }, search, sorter) : null,
        list], all.total > 0 ? 'owed' : ''))));
  paintList();
}

function debtRow(g, today, refresh) {
  const age = daysOld(g.oldest, today);
  return h('div', { class: 'debt-row', 'data-ckey': g.ckey },
    h('button', { class: 'debt-main', type: 'button', onclick: () => showCustomer(g, today, refresh) },
      h('span', { class: 'debt-name' }, g.name),
      h('small', { class: 'muted' }, T.dash.salesCount(g.count) + ' · ' + T.dash.daysOld(age))),
    h('strong', { class: 'num debt-amt' }, fmt(g.total)),
    h('button', { class: 'btn small', type: 'button', onclick: () => openReceive({ target: { ckey: g.ckey }, who: g.name, owedC: g.total, onDone: refresh }) }, T.dash.receive));
}

async function showCustomer(g, today, refresh) {
  const pays = await getPayments(g.ckey);
  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' },
        h('h2', null, g.name),
        h('button', { class: 'btn secondary', type: 'button', onclick: closeTopSheet }, T.common.close)),
      h('div', { class: 'due' }, h('span', null, T.dash.owesNow), h('strong', { class: 'num' }, fmt(g.total))),
      g.phone ? h('p', null, '📞 ', h('a', { href: 'tel:' + g.phone }, g.phone)) : null,
      h('button', { class: 'btn secondary wide', type: 'button', id: 'print-statement', onclick: () => safePrint((cfg) => statementNode({ g, pays, today }, cfg)) }, icon('print', 20), T.print.printStatement),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn', type: 'button', onclick: () => openReceive({ target: { ckey: g.ckey }, who: g.name, owedC: g.total, onDone: refresh }) }, T.dash.receive),
        h('button', { class: 'btn secondary', type: 'button', onclick: () => showReminder(g) }, T.dash.reminder),
        g.phone ? h('a', { class: 'btn secondary', href: 'tel:' + g.phone }, T.dash.call) : null),
      h('h3', null, T.dash.unpaidSales),
      h('div', { class: 'detail-lines' }, g.sales.map((s) =>
        h('div', { class: 'unpaid-sale' },
          h('div', { class: 'grow' },
            h('div', null, `#${s.no} · ${niceDate(s.date)} · ${T.dash.daysOld(daysOld(s.date, today))}`),
            h('small', { class: 'muted' }, s.items.map((i) => `${i.name} x${i.qty}`).join(', '))),
          h('div', { class: 'right' }, h('strong', { class: 'num' }, fmt(s.balanceC)), h('small', { class: 'muted num block' }, `${T.records.total2} ${fmt(s.totalC)}`)),
          h('button', { class: 'btn secondary small', type: 'button', onclick: () => openReceive({ target: { saleNo: s.no }, who: g.name, owedC: s.balanceC, onDone: refresh }) }, T.dash.payThis)))),
      pays.length ? h('h3', null, T.dash.history) : null,
      pays.length ? h('div', null, pays.slice(0, 20).map((p) =>
        h('div', { class: 'kv' }, h('span', null, niceDate(p.date) + ' · ' + niceTime(p.time)), h('strong', { class: 'num' }, fmt(p.amountC))))) : null),
    { label: g.name });
}

function showReminder(g) {
  let lang = 'tl';
  const area = h('textarea', { class: 'text-input msg', rows: '6', 'aria-label': T.remind.message });
  const chips = new Map();
  const setLang = (l) => { lang = l; area.value = reminderText({ lang, name: g.name, owedC: g.total }); for (const [k, b] of chips) { b.classList.toggle('on', k === l); b.setAttribute('aria-pressed', String(k === l)); } };
  for (const l of ['tl', 'en']) chips.set(l, h('button', { class: 'chip', type: 'button', 'aria-pressed': 'false', onclick: () => setLang(l) }, T.remind[l]));
  async function copy() {
    try { await navigator.clipboard.writeText(area.value); toast(T.remind.copied, 'ok'); }
    catch { area.select(); toast(T.remind.copyFail, 'bad'); }
  }
  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, T.remind.title), h('button', { class: 'btn secondary', type: 'button', onclick: closeTopSheet }, T.common.back)),
      h('div', { class: 'label' }, T.remind.lang),
      h('div', { class: 'row' }, [...chips.values()]),
      h('div', { class: 'label' }, T.remind.message),
      area,
      h('button', { class: 'btn big wide', type: 'button', onclick: copy }, T.remind.copy),
      g.phone ? h('a', { class: 'btn secondary wide', href: 'sms:' + g.phone, onclick: () => { try { navigator.clipboard.writeText(area.value); } catch { /* ignore */ } } }, T.dash.sms) : null),
    { label: T.remind.title });
  setLang(lang);
}
