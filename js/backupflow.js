// The screens' side of Backup / Restore / Reset all. The rules (what a good file is, when a backup is due) live in backup.js.
import { h, toast, openSheet, closeTopSheet, confirmSheet } from './ui.js';
import { exportAll, importAll, resetAll, getMeta, setMeta, localParts } from './db.js';
import { makeBackup, checkBackup, backupFileName, APP_VERSION } from './backup.js';
import { requirePin } from './pin.js';
import { T } from './text.js';

export const FLASH_KEY = 'marisa.flash'; // a message to show after the page reloads

export const niceStamp = (ts) => new Date(ts).toLocaleDateString(T.locale, { year: 'numeric', month: 'short', day: 'numeric' });
const told = () => window.dispatchEvent(new Event('marisa-backup'));

export async function downloadBackup() {
  try {
    const { stores, meta } = await exportAll();
    const text = JSON.stringify(makeBackup({ stores, meta, version: APP_VERSION }));
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = h('a', { href: url, download: backupFileName(localParts(Date.now()).date) });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    await setMeta('lastBackup', Date.now());
    told();
    toast(T.backup.done, 'ok');
    return true;
  } catch {
    toast(T.backup.failed, 'bad');
    return false;
  }
}

// A question with 2 buttons and one extra button that does something and leaves the question open.
function ask({ title, message, yes, no, danger, extra }) {
  return new Promise((resolve) => {
    let answer = false;
    const done = (v) => { answer = v; closeTopSheet(); };
    openSheet(
      h('div', { class: 'sheet-body stack' },
        h('h2', null, title), h('p', null, message),
        extra ? h('button', { class: 'btn secondary wide', type: 'button', id: 'ask-extra', onclick: extra.run }, extra.label) : null,
        h('div', { class: 'row end' },
          h('button', { class: 'btn secondary big', type: 'button', id: 'ask-no', onclick: () => done(false) }, no),
          h('button', { class: 'btn big' + (danger ? ' danger' : ''), type: 'button', id: 'ask-yes', onclick: () => done(true) }, yes))),
      { label: title, onClose: () => resolve(answer) });
  });
}

function reloadWith(message) {
  try { sessionStorage.setItem(FLASH_KEY, message); localStorage.removeItem('marisa.draft'); } catch { /* fine */ }
  location.hash = '#/sell';
  location.reload();
}

export async function restoreFlow(file) {
  let text = '';
  try { text = await file.text(); } catch { /* handled below */ }
  const chk = checkBackup(text);
  if (!chk.ok) { toast(T.backup.badFile, 'bad'); return; } // nothing was touched
  const yes = await ask({
    title: T.backup.restoreTitle,
    message: T.backup.restoreMsg(chk.counts.sales, chk.counts.menu, chk.counts.expenses, chk.exportedAt ? niceStamp(chk.exportedAt) : T.backup.unknownDate),
    yes: T.backup.restoreYes, no: T.backup.restoreNo, danger: true,
    extra: { label: T.backup.saveFirst, run: () => downloadBackup() },
  });
  if (!yes) return;
  try { await importAll(chk); } catch { toast(T.backup.badFile, 'bad'); return; } // one transaction: a failure changes nothing
  reloadWith(T.backup.restored);
}

export async function resetFlow() {
  if (!(await requirePin())) return;
  const go = await ask({
    title: T.backup.resetTitle, message: T.backup.resetMsg, yes: T.backup.resetYes, no: T.backup.resetNo, danger: true,
    extra: { label: T.backup.resetBackupFirst, run: () => downloadBackup() },
  });
  if (!go) return;
  if (!(await confirmSheet({ title: T.backup.resetSureTitle, message: T.backup.resetSureMsg, yes: T.backup.resetSureYes, no: T.backup.resetNo, danger: true }))) return;
  try { await resetAll(); } catch { toast(T.backup.failed, 'bad'); return; }
  reloadWith(T.backup.resetDone);
}

export async function backupTimes() {
  return { lastBackup: await getMeta('lastBackup'), installedAt: await getMeta('installedAt') };
}
