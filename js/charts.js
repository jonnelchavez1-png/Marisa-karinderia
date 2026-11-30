// Simple graphs made of plain HTML and CSS (no library, works offline). Tap a bar to read its exact value.
import { h } from './ui.js';
import { fmt } from './money.js';
import { T } from './text.js';

// points: [{ key, label, value, full }]  label = short text under the bar (or '' to skip), full = text shown when tapped
export function columnChart({ title, points, id }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const total = points.reduce((n, p) => n + Math.max(0, p.value), 0);
  const readout = h('p', { class: 'chart-read', role: 'status' }, T.dash.chartTap);
  const cols = points.map((p, i) => {
    const bar = h('span', { class: 'vbar' + (p.value > 0 ? '' : ' zero') });
    bar.style.height = `${p.value > 0 ? Math.max(3, Math.round((p.value / max) * 100)) : 0}%`; // set through the page, not an inline style attribute (the security rules forbid those)
    const col = h('button', { class: 'vcol', type: 'button', 'data-i': String(i), 'aria-label': T.dash.chartOne(p.full, fmt(p.value)),
      onclick: () => { for (const c of box.querySelectorAll('.vcol.on')) c.classList.remove('on'); col.classList.add('on'); readout.textContent = T.dash.chartOne(p.full, fmt(p.value)); } }, bar);
    return col;
  });
  const labels = h('div', { class: 'vlabels', 'aria-hidden': 'true' }, points.map((p) => h('span', null, p.label || '')));
  const box = h('div', { class: 'card chart', id }, h('h3', null, title),
    total > 0
      ? [h('div', { class: 'chart-top muted' }, h('span', { class: 'num' }, fmt(max)), h('span', null, '')), h('div', { class: 'vchart' }, cols), labels, readout]
      : h('p', { class: 'empty-state' }, T.dash.chartNone));
  return box;
}

const sized = (el, pct) => { el.style.width = pct + '%'; return el; };

// rows: [{ label, value, valueText, note }]  tone: 'tide' | 'amber'
export function barList({ title, rows, tone = 'tide', id }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return h('div', { class: 'card chart', id }, h('h3', null, title),
    rows.length ? h('div', { class: 'hbars' }, rows.map((r) =>
      h('div', { class: 'hrow', 'data-key': r.key || r.label },
        h('div', { class: 'hrow-top' }, h('span', { class: 'hrow-label' }, r.label), h('strong', { class: 'num' }, r.valueText)),
        h('div', { class: 'hbar-track' }, sized(h('span', { class: 'hbar ' + (r.tone || tone) }), Math.max(2, Math.round((r.value / max) * 100)))),
        r.note ? h('small', { class: 'muted' }, r.note) : null)))
      : h('p', { class: 'empty-state' }, T.dash.chartNone));
}
