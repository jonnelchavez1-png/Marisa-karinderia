import { T } from './text.js';
// Date ranges for the Buod filters. All dates are local "YYYY-MM-DD" text. Weeks start on Monday.
const p2 = (n) => String(n).padStart(2, '0');
const toYmd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const fromYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };

export const addDays = (ymd, n) => { const d = fromYmd(ymd); d.setDate(d.getDate() + n); return toYmd(d); };
export const todayYmd = () => toYmd(new Date());
export const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

export function weekRange(ymd) {
  const d = fromYmd(ymd);
  const back = (d.getDay() + 6) % 7; // Monday = 0
  const from = addDays(ymd, -back);
  return { from, to: addDays(from, 6) };
}

export function monthRange(ymd) {
  const d = fromYmd(ymd);
  const first = new Date(d.getFullYear(), d.getMonth(), 1, 12);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12);
  return { from: toYmd(first), to: toYmd(last) };
}

export function yearRange(ymd) {
  const y = fromYmd(ymd).getFullYear();
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

// kind: today | yesterday | week | month | year | custom
export function periodRange(kind, today, custom = {}) {
  if (kind === 'yesterday') { const y = addDays(today, -1); return { from: y, to: y }; }
  if (kind === 'week') return weekRange(today);
  if (kind === 'month') return monthRange(today);
  if (kind === 'year') return yearRange(today);
  if (kind === 'custom') {
    const from = isYmd(custom.from) ? custom.from : today;
    const to = isYmd(custom.to) ? custom.to : from;
    return { from, to };
  }
  return { from: today, to: today };
}

// Short readable dates and times (used by every Ulat screen)
export function niceDate(ymd) {
  const [y, m, dd] = ymd.split('-').map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString(T.locale, { month: 'short', day: 'numeric', year: 'numeric' });
}
export function niceTime(hhmm) {
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, hh, mm).toLocaleTimeString(T.locale, { hour: 'numeric', minute: '2-digit' });
}
