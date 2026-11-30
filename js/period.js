// ONE date filter for the three Ulat screens (Dashboard, Buong Kita at Benta, Mga Gastos).
// The choice is kept while you move between them, so every screen always shows the same dates.
import { h, openSheet, closeTopSheet } from './ui.js';
import { icon } from './icons.js';
import { periodRange, isYmd, niceDate } from './dates.js';
import { getSales, getExpenses, localParts } from './db.js';
import { T } from './text.js';

const state = { period: 'today', custom: { from: '', to: '' } };
const SEGMENTS = ['today', 'week', 'month', 'year'];

// { today, from, to, bad, all }  bad = the "from" date is after the "to" date
export async function currentRange() {
  const today = localParts(Date.now()).date;
  const { period, custom } = state;
  if (period === 'all') {
    const [s, e] = await Promise.all([getSales(), getExpenses()]);
    const dates = [...s.map((x) => x.date), ...e.map((x) => x.date)].sort();
    return { today, from: dates[0] || today, to: today, bad: false, all: true };
  }
  const r = periodRange(period, today, custom);
  const bad = period === 'custom' && isYmd(custom.from) && isYmd(custom.to) && custom.from > custom.to;
  return { today, from: r.from, to: r.to, bad, all: false };
}

// "Today", "Mar 3 – Mar 9, 2026", "All dates"
export function rangeText(r) {
  if (r.all) return T.dash.allDates;
  return r.from === r.to ? niceDate(r.from) : `${niceDate(r.from)} – ${niceDate(r.to)}`;
}

// The row with Ngayon | Linggo | Buwan | Taon and the calendar button (Kahapon, Lahat ng petsa, or your own dates).
export function dateBar(r, refresh) {
  const segs = h('div', { class: 'segmented', role: 'group', 'aria-label': T.dash.segLabel }, SEGMENTS.map((p) =>
    h('button', { class: 'seg-btn' + (state.period === p ? ' on' : ''), type: 'button', 'data-period': p, 'aria-pressed': String(state.period === p),
      onclick: () => { state.period = p; refresh(); } }, T.dash.seg[p])));
  const calOn = ['yesterday', 'custom', 'all'].includes(state.period);
  const calBtn = h('button', { class: 'cal-btn' + (calOn ? ' on' : ''), type: 'button', id: 'pick-date', 'aria-label': T.dash.calendar, 'aria-pressed': String(calOn),
    onclick: () => openDatePicker(r, refresh) }, icon('calendar', 22));
  return h('div', { class: 'datebar' }, segs, calBtn);
}

function openDatePicker(r, refresh) {
  const { today } = r;
  const fromIn = h('input', { type: 'date', class: 'date-input', id: 'd-from', max: today, value: r.from });
  const toIn = h('input', { type: 'date', class: 'date-input', id: 'd-to', max: today, value: r.to });
  const err = h('p', { class: 'note bad', role: 'alert', hidden: true }, T.dash.badRange);
  const choose = (p) => { state.period = p; closeTopSheet(); refresh(); };
  const quick = (p, text) => h('button', { class: 'chip' + (state.period === p ? ' on' : ''), type: 'button', 'data-period': p, onclick: () => choose(p) }, text);
  openSheet(
    h('div', { class: 'sheet-body stack' },
      h('div', { class: 'row between' }, h('h2', null, T.dash.pickTitle), h('button', { class: 'btn secondary small', type: 'button', onclick: closeTopSheet }, T.common.close)),
      h('div', { class: 'row wrap' }, quick('yesterday', T.dash.filters.yesterday), quick('all', T.dash.allDates)),
      h('div', { class: 'row wrap dates' },
        h('label', { class: 'field' }, h('span', { class: 'label' }, T.dash.from), fromIn),
        h('label', { class: 'field' }, h('span', { class: 'label' }, T.dash.to), toIn)),
      err,
      h('button', { class: 'btn big wide', type: 'button', id: 'd-apply', onclick: () => {
        if (!isYmd(fromIn.value) || !isYmd(toIn.value)) return;
        if (fromIn.value > toIn.value) { err.hidden = false; return; }
        state.custom.from = fromIn.value; state.custom.to = toIn.value;
        choose('custom');
      } }, T.dash.apply)),
    { label: T.dash.pickTitle });
}
