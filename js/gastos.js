// MGA GASTOS (third part of Ulat): one card for each type of gastos (icon, total, how many), the history, add / fix / download.
// The totals come from the same expenses the Dashboard uses (one list in the database), for the same dates.
import { h, toast } from './ui.js';
import { icon } from './icons.js';
import { fmt } from './money.js';
import { getExpenses } from './db.js';
import { EXPENSE_CATS, IN_FOOD_COST } from './sales.js';
import { currentRange, rangeText, dateBar } from './period.js';
import { niceDate } from './dates.js';
import { reportSwitch } from './reportnav.js';
import { openExpenseEditor } from './expenses.js';
import { expensesToCsv, downloadText } from './csv.js';
import { T } from './text.js';

const CAT_ICON = { ingredients: 'basket', grocery: 'cart', gas: 'flame', transport: 'bus', packaging: 'box', utilities: 'bolt', other: 'dots' };
let only = ''; // '' = every type, or one type (tap its card)

export async function renderGastos(root) {
  const refresh = () => renderGastos(root);
  const rng = await currentRange();
  const { from, to, today, bad } = rng;
  const expenses = bad ? [] : await getExpenses(from, to);
  const totalC = expenses.reduce((n, e) => n + e.amountC, 0);
  const by = new Map(EXPENSE_CATS.map((c) => [c, { amountC: 0, n: 0 }]));
  for (const e of expenses) { const b = by.get(e.category); if (b) { b.amountC += e.amountC; b.n += 1; } }
  const shown = only ? expenses.filter((e) => e.category === only) : expenses;

  const E = T.exp;
  const total = h('div', { class: 'kcard tone-orange wide', 'data-card': 'expenses' },
    h('span', { class: 'kcard-ic' }, icon('wallet', 26)), h('span', { class: 'kcard-label' }, E.total),
    h('strong', { class: 'kcard-val num', id: 'exp-total' }, fmt(totalC)), h('small', { class: 'kcard-hint' }, E.records(expenses.length)));

  const cats = h('div', { class: 'catgrid', role: 'group', 'aria-label': E.catsTitle }, EXPENSE_CATS.map((c) => {
    const b = by.get(c);
    return h('button', { class: 'catcard' + (only === c ? ' on' : '') + (b.n ? '' : ' none'), type: 'button', 'data-cat': c, 'aria-pressed': String(only === c),
      onclick: () => { only = only === c ? '' : c; refresh(); } },
      h('span', { class: 'kcard-ic' }, icon(CAT_ICON[c], 26)),
      h('span', { class: 'kcard-label' }, E.cats[c]),
      h('strong', { class: 'kcard-val num' }, fmt(b.amountC)),
      h('small', { class: 'kcard-hint' }, E.records(b.n)));
  }));

  const list = shown.length ? h('div', { class: 'exp-list' }, shown.map((e) =>
    h('button', { class: 'exp-row', type: 'button', 'data-id': e.id, onclick: () => openExpenseEditor({ expense: e, onDone: refresh }) },
      h('span', { class: 'exp-main' }, h('strong', null, E.cats[e.category]), h('small', { class: 'muted' }, niceDate(e.date) + (e.note ? ' · ' + e.note : ''))),
      h('strong', { class: 'num' }, fmt(e.amountC)))))
    : h('p', { class: 'empty-state' }, only ? E.noneCat : E.none);

  function csv() {
    if (!shown.length) { toast(T.records.nothingToDownload, 'bad'); return; }
    downloadText(`marisa-gastos-${from}${from === to ? '' : '_' + to}.csv`, expensesToCsv(shown));
    toast(T.records.downloaded, 'ok');
  }

  const hasCost = EXPENSE_CATS.some((c) => IN_FOOD_COST.includes(c) && by.get(c).n > 0);
  root.replaceChildren(h('section', { class: 'page report' },
    reportSwitch('expenses'),
    dateBar(rng, refresh),
    h('p', { class: 'period-label', role: 'status' }, h('span', { class: 'muted' }, T.dash.periodLabel + ': '), h('strong', null, rangeText(rng))),
    bad ? h('p', { class: 'note bad', role: 'alert' }, T.dash.badRange) : null,
    h('button', { class: 'btn big wide', type: 'button', id: 'add-expense', onclick: () => openExpenseEditor({ date: from === to ? from : today, onDone: refresh }) }, E.add),
    total, cats,
    hasCost ? h('p', { class: 'note muted' }, E.inCostNote) : null,
    h('div', { class: 'row between list-head' },
      h('h3', null, only ? E.onlyCat(E.cats[only]) : E.historyTitle),
      h('div', { class: 'row' },
        only ? h('button', { class: 'btn secondary small', type: 'button', id: 'exp-all', onclick: () => { only = ''; refresh(); } }, E.showAll) : null,
        h('button', { class: 'btn secondary small', type: 'button', id: 'csv-expenses', onclick: csv }, icon('download', 20), T.dash.csvExpenses.replace(/^⬇\s*/, '')))),
    list));
}
