// SETTING: locked with a 4-digit PIN. Inside: Menu at Puhunan, PIN, install the app, see how data is stored.
// Also: Backup / Restore / Reset all, and printer settings.
import { h, toast, confirmSheet } from './ui.js';
import { countSales, getMeta } from './db.js';
import { runPinFlow, isUnlocked, onLock, lockNow, changePinFlow, newCodeFlow } from './pin.js';
import { canInstall, isInstalled, isIos, promptInstall } from './install.js';
import { icon } from './icons.js';
import { APP_VERSION, backupDue } from './backup.js';
import { downloadBackup, restoreFlow, resetFlow, backupTimes, niceStamp } from './backupflow.js';
import { signOut } from './home.js';
import { getQr, saveQr, clearQr, pictureToQr } from './qr.js';
import { getPrintCfg, savePrintCfg, cleanCfg, printNode, testNode, PAPERS } from './print.js';
import { serialPrintingAvailable, printerConnected, connectPrinter, disconnectPrinter, onPrinterChange } from './printer-connection.js';
import { T, getLang, setLang, LANGS } from './text.js';

export { APP_VERSION };

let stopListening = null;
let stopPrinterListening = null;

export async function renderSettings(root) {
  if (stopListening) { stopListening(); stopListening = null; }
  if (stopPrinterListening) { stopPrinterListening(); stopPrinterListening = null; }
  if (!isUnlocked()) {
    // Locked: show the PIN page right inside this tab. When it is right, the real Setting screen replaces it.
    const box = h('section', { class: 'page lock-page' });
    root.replaceChildren(box);
    await runPinFlow(box, { onDone: () => { if (box.isConnected) renderSettings(root); } });
    return;
  }
  stopListening = onLock(() => { if (root.isConnected && document.querySelector('.tab.on[data-tab="settings"]')) renderSettings(root); });
  const count = await countSales();
  const persisted = await getMeta('persisted');
  const S = T.settings;

  const installCard = (() => {
    if (isInstalled()) return h('p', null, S.installed);
    return h('div', { class: 'stack' },
      h('p', null, S.installText),
      h('button', { class: 'btn big wide', type: 'button', onclick: async () => {
        if (canInstall()) {
          const r = await promptInstall();
          if (r === 'accepted') toast(S.installing, 'ok');
        } else {
          toast(isIos() ? S.ios : S.manual);
        }
      } }, S.installBtn),
      h('p', { class: 'muted small' }, S.manual));
  })();

  // ----- backup, restore -----
  const times = await backupTimes();
  const due = backupDue(times);
  const fileIn = h('input', { type: 'file', id: 'restore-file', accept: '.json,application/json', hidden: true,
    onchange: async () => { const f = fileIn.files && fileIn.files[0]; fileIn.value = ''; if (f) await restoreFlow(f); } });
  const backupCard = h('div', { class: 'card stack', id: 'backup-card' },
    h('h2', null, T.backup.title),
    h('p', null, T.backup.text),
    h('p', { class: 'last-backup', id: 'last-backup' }, times.lastBackup ? T.backup.last(niceStamp(times.lastBackup)) : T.backup.never),
    due ? h('p', { class: 'note', role: 'status' }, T.backup.due) : null,
    h('button', { class: 'btn big wide', type: 'button', id: 'backup-now', onclick: async () => { await downloadBackup(); if (root.isConnected) renderSettings(root); } }, icon('download', 22), T.backup.now),
    h('button', { class: 'btn secondary wide', type: 'button', id: 'restore-btn', onclick: () => fileIn.click() }, T.backup.restore),
    fileIn);

  // ----- printer -----
  const pc = await getPrintCfg();
  let paper = pc.paper;
  const shopIn = h('input', { class: 'text-input', id: 'p-shop', type: 'text', maxlength: '60', value: pc.shop });
  const headerIn = h('input', { class: 'text-input', id: 'p-header', type: 'text', maxlength: '120', value: pc.header });
  const footerIn = h('input', { class: 'text-input', id: 'p-footer', type: 'text', maxlength: '120', value: pc.footer });
  const paperBtns = new Map(PAPERS.map((p) => [p, h('button', { class: 'seg-btn' + (p === paper ? ' on' : ''), type: 'button', 'data-paper': p, 'aria-pressed': String(p === paper),
    onclick: () => { paper = p; for (const [k, b] of paperBtns) { b.classList.toggle('on', k === p); b.setAttribute('aria-pressed', String(k === p)); } } }, T.print['p' + p])]));
  const formCfg = () => cleanCfg({ shop: shopIn.value, header: headerIn.value, footer: footerIn.value, paper, auto: false });
  const printerStatus = h('p', { class: 'note printer-status', id: 'printer-status', role: 'status', 'aria-live': 'polite' }, printerConnected() ? T.print.connected : T.print.notConnected);
  const printerConnectBtn = h('button', { class: 'btn big wide', type: 'button', id: 'printer-connect', onclick: async () => {
    if (printerConnected()) {
      printerConnectBtn.disabled = true;
      try {
        await disconnectPrinter();
        printerStatus.textContent = T.print.notConnected;
        printerConnectBtn.textContent = T.print.connect;
      } catch {
        printerStatus.textContent = T.print.connectFailed;
      } finally { printerConnectBtn.disabled = false; }
      return;
    }
    if (!serialPrintingAvailable()) {
      toast(T.print.directUnavailable, 'bad');
      return;
    }
    printerConnectBtn.disabled = true;
    try {
      await connectPrinter();
      printerStatus.textContent = T.print.connected;
      printerConnectBtn.textContent = T.print.disconnect;
      toast(T.print.connected, 'ok');
    } catch (error) {
      printerStatus.textContent = error && error.name === 'NotFoundError' ? T.print.noPort : T.print.connectFailed;
      toast(printerStatus.textContent, 'bad');
    } finally { printerConnectBtn.disabled = false; }
  } }, icon('print', 20), printerConnected() ? T.print.disconnect : T.print.connect);
  const syncPrinterCard = (connected = printerConnected(), reason = 'state') => {
    printerStatus.textContent = connected ? T.print.connected : T.print.notConnected;
    printerStatus.classList.toggle('is-connected', connected);
    printerStatus.classList.toggle('is-disconnected', !connected);
    printerConnectBtn.textContent = connected ? T.print.disconnect : T.print.connect;
    if (reason === 'lost') toast(T.print.disconnected, 'bad');
  };
  syncPrinterCard();
  stopPrinterListening = onPrinterChange(syncPrinterCard);

  const printerStatus = h('p', { class: 'note', id: 'printer-status', role: 'status' }, printerConnected() ? T.print.connected : T.print.notConnected);
    h('h2', null, T.print.title),
    h('p', null, T.print.text),
    printerStatus,
    printerConnectBtn,
    h('p', { class: 'muted small' }, T.print.connectionHelp),
    h('label', { class: 'field' }, h('span', { class: 'label' }, T.print.shop), shopIn),
    h('label', { class: 'field' }, h('span', { class: 'label' }, T.print.header), headerIn),
    h('label', { class: 'field' }, h('span', { class: 'label' }, T.print.footer), footerIn),
    h('div', { class: 'label' }, T.print.paper),
    h('div', { class: 'seg', role: 'group', 'aria-label': T.print.paper }, [...paperBtns.values()]),
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn', type: 'button', id: 'p-save', onclick: async () => { await savePrintCfg(formCfg()); toast(T.print.saved, 'ok'); } }, T.print.save),
      h('button', { class: 'btn secondary', type: 'button', id: 'p-test', onclick: async () => { const c = formCfg(); try { await printNode(testNode(c), c); } catch { toast(T.print.failed, 'bad'); } } }, icon('print', 20), T.print.test)),
    h('p', { class: 'muted small' }, T.print.note));

  // ----- payment QR -----
  const Q = T.qr;
  let savedQr = await getQr();
  let draftImg = null;                       // a picture just chosen, not saved yet
  const qrPreview = h('div', { class: 'qr-preview', id: 'qr-preview' });
  const qrLabelIn = h('input', { class: 'text-input', id: 'q-label', type: 'text', maxlength: '30', placeholder: Q.labelPlaceholder, value: savedQr ? savedQr.label : '', oninput: paintQr });
  const qrFile = h('input', { type: 'file', id: 'q-file', accept: 'image/*', hidden: true,
    onchange: async () => {
      const f = qrFile.files && qrFile.files[0]; qrFile.value = '';
      if (!f) return;
      try { draftImg = await pictureToQr(f); paintQr(); } catch { toast(Q.badFile, 'bad'); }
    } });
  const qrPick = h('button', { class: 'btn secondary wide', type: 'button', id: 'q-pick', onclick: () => qrFile.click() });
  const qrSave = h('button', { class: 'btn wide', type: 'button', id: 'q-save', onclick: async () => {
    const img = draftImg || (savedQr && savedQr.img);
    if (!img) return;
    try { await saveQr({ label: qrLabelIn.value, img }); } catch { toast(T.sell.saveFail, 'bad'); return; }
    savedQr = await getQr(); draftImg = null; paintQr(); toast(Q.saved, 'ok');
  } }, Q.save);
  const qrRemove = h('button', { class: 'btn secondary wide danger-text', type: 'button', id: 'q-remove', onclick: async () => {
    if (!(await confirmSheet({ title: Q.removeTitle, message: Q.removeMsg, yes: Q.removeYes, no: Q.removeNo, danger: true }))) return;
    await clearQr(); savedQr = null; draftImg = null; qrLabelIn.value = ''; paintQr(); toast(Q.removed, 'ok');
  } }, Q.remove);
  function paintQr() {
    const shown = draftImg || (savedQr && savedQr.img);
    qrPreview.replaceChildren(shown ? h('img', { class: 'qr-img', src: shown, alt: T.pay.qrAlt }) : h('p', { class: 'muted' }, Q.none));
    qrPick.textContent = shown ? Q.replace : Q.pick;
    const changed = !!draftImg || (savedQr && qrLabelIn.value.trim() !== savedQr.label);
    qrSave.hidden = !shown || !changed;
    qrRemove.hidden = !savedQr;
  }
  const qrCard = h('div', { class: 'card stack', id: 'qr-card' },
    h('h2', null, Q.title),
    h('p', null, Q.text),
    qrPreview,
    h('label', { class: 'field' }, h('span', { class: 'label' }, Q.labelLabel), qrLabelIn),
    qrPick, qrSave, qrRemove, qrFile,
    h('p', { class: 'muted small' }, Q.note));
  paintQr();

  const langCard = h('div', { class: 'card stack' },
    h('h2', null, S.langTitle),
    h('p', null, S.langText),
    h('div', { class: 'row wrap', role: 'group', 'aria-label': S.langTitle }, LANGS.map((l) =>
      h('button', { class: 'chip' + (getLang() === l ? ' on' : ''), type: 'button', 'data-lang': l, 'aria-pressed': String(getLang() === l),
        onclick: () => { if (getLang() !== l) { setLang(l); location.reload(); } } }, S.langNames[l]))));

  root.replaceChildren(h('section', { class: 'page' },
    langCard,
    qrCard,
    backupCard,
    printerCard,
    h('div', { class: 'card stack' },
      h('h2', null, S.pinTitle),
      h('p', null, S.pinText),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn secondary', type: 'button', id: 'change-pin', onclick: () => changePinFlow() }, S.changePin),
        h('button', { class: 'btn secondary', type: 'button', id: 'new-code', onclick: () => newCodeFlow() }, S.newCode)),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn secondary', type: 'button', id: 'lock-now', onclick: () => lockNow() }, S.lockNow),
        h('button', { class: 'btn', type: 'button', id: 'sign-out', onclick: () => { signOut().then(() => { location.hash = '#/sell'; location.reload(); }); } }, S.signOut))),
    h('div', { class: 'card stack' }, h('h2', null, S.installTitle), installCard),
    h('div', { class: 'card stack' },
      h('h2', null, S.dataTitle),
      h('p', null, S.dataText),
      h('div', { class: 'kv' }, h('span', null, S.salesSaved), h('strong', { class: 'num' }, String(count))),
      h('div', { class: 'kv' }, h('span', null, S.protectedStorage),
        h('strong', null, persisted === true ? S.yes : persisted === false ? S.no : S.unknown)),
      h('button', { class: 'btn secondary wide danger-text', type: 'button', id: 'reset-all', onclick: () => resetFlow() }, T.backup.resetBtn)),
    h('div', { class: 'card' }, h('div', { class: 'kv' }, h('span', null, S.version), h('strong', null, APP_VERSION)))));
}
