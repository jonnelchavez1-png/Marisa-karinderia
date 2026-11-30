import { T } from './text.js';

// Small helpers for building screens. Text is always set as text (never as HTML), so a food name can never inject code.

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'disabled' || k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const add = (kid) => {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) kid.forEach(add);
    else el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  };
  kids.forEach(add);
  return el;
}

// ---- toast (short message at the bottom) ----
let toastTimer = null;
export function toast(message, kind = 'info') {
  const box = document.getElementById('toast');
  if (!box) return;
  box.textContent = message;
  box.className = 'toast show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = 'toast'; }, kind === 'bad' ? 6000 : 3500);
}

// ---- sheets (pop-up screens). The Android Back button closes the sheet instead of leaving the app. ----
const stack = [];

export function openSheet(content, { label = T.common.dialog, onClose, wide = false } = {}) {
  const sheet = h('div', { class: 'sheet' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' }, content);
  const back = h('div', { class: 'sheet-back' }, sheet);
  const note = document.getElementById('toast');
  if (note) note.className = 'toast'; // an old message must not sit on top of a new pop-up
  document.body.append(back);
  history.pushState({ sheet: stack.length + 1 }, '');
  stack.push({ back, onClose });
  sheet.focus();
  return sheet;
}

export function closeTopSheet() {
  if (stack.length) history.back(); // the popstate handler below does the removing
}

// Close every open pop-up at once (e.g. after saving a payment).
export function closeAllSheets() {
  if (stack.length) history.go(-stack.length);
}

export function sheetOpen() { return stack.length > 0; }

window.addEventListener('popstate', () => {
  const depth = (history.state && history.state.sheet) || 0; // how many pop-ups should still be open
  while (stack.length > depth) {
    const top = stack.pop();
    top.back.remove();
    if (top.onClose) top.onClose();
  }
});

// Yes/No question. Resolves true or false.
export function confirmSheet({ title, message, yes = T.common.yes, no = T.common.no, danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const done = (v) => { answer = v; closeTopSheet(); };
    openSheet(
      h('div', { class: 'sheet-body stack' },
        h('h2', null, title),
        message ? h('p', null, message) : null,
        h('div', { class: 'row end' },
          h('button', { class: 'btn secondary big', type: 'button', onclick: () => done(false) }, no),
          h('button', { class: 'btn big' + (danger ? ' danger' : ''), type: 'button', onclick: () => done(true) }, yes))),
      { label: title, onClose: () => resolve(answer) });
  });
}
