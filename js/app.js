// App shell: header, the 4 always-visible tabs (Benta, Pagkain, Ulat, Setting), offline note, install button, service worker.
import { h, toast } from './ui.js';
import { openDb, setMeta, getMeta, applyMeatPrice } from './db.js';
import { backupDue } from './backup.js';
import { FLASH_KEY, backupTimes } from './backupflow.js';
import { renderSell } from './sell.js';
import { renderFoods } from './foods.js';
import { renderDashboard } from './dashboard.js';
import { renderRecords } from './records.js';
import { renderGastos } from './gastos.js';
import { renderSettings } from './settings.js';
import { canInstall, isInstalled, isIos, onInstallChange, promptInstall } from './install.js';
import { printerConnected, onPrinterChange } from './printer-connection.js';
import { icon } from './icons.js';
import { signedIn, showHome } from './home.js';
import { T, getLang } from './text.js';

// Ulat holds three views: Dashboard (#/dashboard), Buong Kita at Benta (#/records) and Mga Gastos (#/expenses). The old addresses still work.
const TABS = [
  { id: 'sell', label: T.tabs.sell, icon: 'sell', render: renderSell },
  { id: 'foods', label: T.tabs.foods, icon: 'foods', render: renderFoods },
  { id: 'dashboard', label: T.tabs.report, icon: 'report', render: renderDashboard },
  { id: 'settings', label: T.tabs.settings, icon: 'settings', render: renderSettings },
];
const VIEWS = { sell: TABS[0], foods: TABS[1], dashboard: TABS[2], records: { ...TABS[2], render: renderRecords }, expenses: { ...TABS[2], render: renderGastos }, settings: TABS[3] };

document.documentElement.lang = getLang() === 'en' ? 'en' : 'fil';
const app = document.getElementById('app');
const view = h('main', { id: 'view', class: 'view' });
const toastBox = h('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });

const installBtn = h('button', { class: 'header-icon-btn install-icon', type: 'button', title: T.top.install, 'aria-label': T.top.install, onclick: async () => {
  if (canInstall()) { const result = await promptInstall(); if (result === 'accepted') toast(T.settings.installing, 'ok'); }
  else toast(isIos() ? T.settings.ios : T.settings.manual);
} }, icon('download', 20));
const offlinePill = h('span', { class: 'pill', hidden: true }, T.top.offline);
const printerBtn = h('button', { class: 'header-icon-btn printer-icon is-off', type: 'button', title: T.top.printerOff, 'aria-label': T.top.printerOff, 'aria-live': 'polite', onclick: () => toast(printerConnected() ? T.top.printerOn : T.top.printerOff) }, icon('print', 20));
// shows when the last backup is 30 days old (or older); tapping it opens Setting
const backupPill = h('a', { class: 'pill backup', id: 'backup-pill', href: '#/settings', hidden: true, 'aria-label': T.backup.pillLabel }, T.backup.pill);

const tabButtons = new Map();
const nav = h('nav', { class: 'tabs', 'aria-label': T.tabsLabel }, TABS.map((t) => {
  const a = h('a', { class: 'tab', href: '#/' + t.id, 'data-tab': t.id }, h('span', { class: 'tab-icon' }, icon(t.icon, 24)), h('span', { class: 'tab-label' }, t.label));
  tabButtons.set(t.id, a);
  return a;
}));

app.replaceChildren(
  h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, h('img', { src: '/icons/icon-192.png', alt: '', width: 38, height: 38 }), h('span', { class: 'brand-copy' }, h('strong', null, T.appName), h('small', null, 'Tindahan ng Madlang People'))),
    h('div', { class: 'top-right' }, printerBtn, backupPill, offlinePill, installBtn)),
  view, nav, toastBox);

function syncInstall() { installBtn.hidden = isInstalled(); }
onInstallChange(syncInstall);
function syncPrinterStatus(connected = printerConnected(), reason = 'state') {
  const label = connected ? T.top.printerOn : T.top.printerOff;
  printerBtn.classList.toggle('is-on', connected);
  printerBtn.classList.toggle('is-off', !connected);
  printerBtn.title = label;
  printerBtn.setAttribute('aria-label', label);
  if (reason === 'lost') toast(T.print.disconnected, 'bad');
}
syncPrinterStatus();
onPrinterChange(syncPrinterStatus);
function syncOnline() { offlinePill.hidden = navigator.onLine; }
window.addEventListener('online', syncOnline);
window.addEventListener('offline', syncOnline);
syncOnline();

async function syncBackup() {
  try { backupPill.hidden = !backupDue(await backupTimes()); } catch { /* the pill is only a reminder */ }
}
window.addEventListener('marisa-backup', syncBackup);

let drawing = 0;
async function route() {
  const id = (location.hash.match(/^#\/(\w+)/) || [])[1];
  const view0 = (Object.hasOwn(VIEWS, id) && VIEWS[id]) || VIEWS.sell; // Benta opens first
  const tab = TABS.find((t) => t.id === view0.id);
  for (const [tid, el] of tabButtons) {
    el.classList.toggle('on', tid === tab.id);
    if (tid === tab.id) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  }
  const mine = ++drawing;
  try {
    const box = h('div', { class: 'view-inner' });
    await view0.render(box);
    if (mine === drawing) view.replaceChildren(box);
  } catch (e) {
    if (mine === drawing) view.replaceChildren(problem(e));
  }
}

function problem(e) {
  const text = e && e.message === 'NO_IDB' ? T.error.noDb : T.error.generic;
  return h('div', { class: 'page' }, h('div', { class: 'card stack error-card', role: 'alert' }, h('h2', null, T.error.title), h('p', null, text),
    h('button', { class: 'btn', type: 'button', onclick: () => location.reload() }, T.error.retry)));
}

window.addEventListener('hashchange', route);

(async function start() {
  view.replaceChildren(h('p', { class: 'muted loading' }, T.loading));
  try {
    await openDb();
    await applyMeatPrice(); // meat ulam: one standard price, ₱60 (only if still at the old starter price)
    if ((await getMeta('installedAt')) === undefined) await setMeta('installedAt', Date.now()); // the 30 days are counted from the first use
    try { const msg = sessionStorage.getItem(FLASH_KEY); if (msg) { sessionStorage.removeItem(FLASH_KEY); setTimeout(() => toast(msg, 'ok'), 400); } } catch { /* fine */ }
    // Ask the phone/tablet not to clear our data when it runs low on space.
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().then((ok) => setMeta('persisted', !!ok)).catch(() => {});
    }
  } catch (e) {
    view.replaceChildren(problem(e));
    return;
  }
  if (!signedIn()) await showHome(); // the Home screen first; the app opens after the PIN
  await route();
  syncBackup();
})();

// Offline support. Only on https (or localhost).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
