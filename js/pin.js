// PIN: 4 numbers, asked in Setting, for I-void, Mag-refund and deleting an expense. NEVER asked when selling.
// "Basic protection only": it keeps casual hands out of Setting; it is not bank-level security.
// The PIN and the Recovery Code are saved scrambled (PBKDF2), never as plain numbers/text.
// After the PIN is typed, protected actions stay open until 3 minutes pass with no tapping, then it locks again.
import { h, openSheet, closeTopSheet } from './ui.js';
import { getMeta, setMeta } from './db.js';
import { attachKeyboard } from './keypad.js';
import { T } from './text.js';

let idleMs = 3 * 60 * 1000;
let unlockedUntil = 0;
let lockTimer = null;
const lockListeners = new Set();

export const _setIdleMs = (ms) => { idleMs = ms; }; // used by tests only
export const isUnlocked = () => Date.now() < unlockedUntil;
export function onLock(fn) { lockListeners.add(fn); return () => lockListeners.delete(fn); }

function schedule() {
  clearTimeout(lockTimer);
  lockTimer = setTimeout(() => { if (isUnlocked()) schedule(); else lockListeners.forEach((fn) => fn()); }, Math.max(50, unlockedUntil - Date.now() + 30));
}
function renew() { if (isUnlocked()) { unlockedUntil = Date.now() + idleMs; schedule(); } }
document.addEventListener('pointerdown', renew, true);
document.addEventListener('keydown', renew, true);
function unlock() { unlockedUntil = Date.now() + idleMs; schedule(); }
export function lockNow() { unlockedUntil = 0; clearTimeout(lockTimer); lockListeners.forEach((fn) => fn()); }

// ---------- scrambling ----------
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function scramble(secret, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return { salt: b64(salt), hash: b64(bits) };
}
async function matches(secret, saved) {
  if (!saved) return false;
  return (await scramble(secret, saved.salt)).hash === saved.hash;
}

const CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no 0/O/1/I/L: easy to read from paper
export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const s = [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
  return s.slice(0, 4) + '-' + s.slice(4);
}
const normCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const hasPin = async () => !!(await getMeta('pin'));

// Saves a new PIN (and, when given, a new Recovery Code).
export async function savePin(pin, code) {
  await setMeta('pin', await scramble(pin));
  if (code) await setMeta('recovery', await scramble(normCode(code)));
  await setMeta('pinFails', { count: 0, until: 0 });
}
export async function saveCode(code) { await setMeta('recovery', await scramble(normCode(code))); }

// Returns { ok } or { ok: false, left } or { ok: false, wait } (seconds to wait). 5 wrong tries = 60 seconds wait.
export async function checkPin(pin) {
  const fails = (await getMeta('pinFails')) || { count: 0, until: 0 };
  if (fails.until > Date.now()) return { ok: false, wait: Math.ceil((fails.until - Date.now()) / 1000) };
  if (await matches(pin, await getMeta('pin'))) { await setMeta('pinFails', { count: 0, until: 0 }); return { ok: true }; }
  const count = fails.count + 1;
  if (count >= 5) { await setMeta('pinFails', { count: 0, until: Date.now() + 60000 }); return { ok: false, wait: 60 }; }
  await setMeta('pinFails', { count, until: 0 });
  return { ok: false, left: 5 - count };
}
export async function checkCode(code) { return matches(normCode(code), await getMeta('recovery')); }

// ---------- screens ----------
function pinKeys(onKey) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'];
  return h('div', { class: 'keypad' }, keys.map((k) => (k === ''
    ? h('span', { 'aria-hidden': 'true' })
    : h('button', { class: 'key', type: 'button', 'aria-label': k === 'back' ? T.pay.deleteDigit : T.pin.keyLabel + ' ' + k, onclick: () => onKey(k) }, k === 'back' ? '⌫' : k))));
}

// Draws the whole PIN flow inside `box` (a pop-up or the Setting screen).
// onDone(true) when the PIN is accepted. cancel (optional) = a function that closes the box.
export async function runPinFlow(box, { onDone, cancel, enterHint, setupHint }) {
  let detach = () => {};
  const show = (...nodes) => { detach(); box.replaceChildren(...nodes); };

  // A page with 4 dots + number pad. onComplete(digits) -> optional text to show under the dots.
  function padPage({ title, hint, extra, onComplete }) {
    let digits = ''; let busy = false;
    const dots = h('div', { class: 'pin-dots', role: 'img', 'aria-label': T.pin.dotsLabel });
    const msg = h('div', { class: 'pin-msg', role: 'status' });
    const paint = () => dots.replaceChildren(...[0, 1, 2, 3].map((i) => h('span', { class: 'pin-dot' + (i < digits.length ? ' on' : '') })));
    const press = async (k) => {
      if (busy) return;
      if (k === 'back') digits = digits.slice(0, -1); else if (digits.length < 4) digits += k;
      paint();
      if (digits.length === 4) {
        busy = true;
        const text = await onComplete(digits);
        busy = false;
        if (!box.isConnected) return;
        digits = ''; paint();
        if (typeof text === 'string') msg.textContent = text;
      }
    };
    show(h('div', { class: 'sheet-body stack pin-page' },
      h('h2', null, title), h('p', { class: 'muted' }, hint), dots, msg, pinKeys(press), extra || null,
      cancel ? h('button', { class: 'btn secondary wide', type: 'button', onclick: cancel }, T.pin.cancel) : null));
    detach = attachKeyboard((k) => { if (/^[0-9]$/.test(k) || k === 'back') press(k); });
    paint();
    return msg;
  }

  function recoveryShowPage(pin, code) {
    show(h('div', { class: 'sheet-body stack pin-page' },
      h('h2', null, T.pin.recoveryTitle),
      h('p', null, T.pin.recoveryHint),
      h('div', { class: 'code-box', role: 'status' }, code),
      h('button', { class: 'btn big wide', type: 'button', onclick: async () => {
        await savePin(pin, code);
        unlock();
        onDone(true);
      } }, T.pin.recoveryWritten)));
  }

  function setupPage(first = '', note = '', fromRecovery = false) {
    if (!first) {
      padPage({ title: fromRecovery ? T.pin.newPinTitle : T.pin.setupTitle, hint: setupHint || T.pin.setupHint, onComplete: async (d) => { setupPage(d, '', fromRecovery); return undefined; } });
      if (note) box.querySelector('.pin-msg').textContent = note;
      return;
    }
    padPage({ title: T.pin.confirmTitle, hint: T.pin.confirmHint, onComplete: async (d) => {
      if (d !== first) { setupPage('', T.pin.mismatch, fromRecovery); return undefined; }
      recoveryShowPage(d, newCode());
      return undefined;
    } });
  }

  function recoveryEnterPage(note = '') {
    const input = h('input', { class: 'text-input code-input', type: 'text', autocomplete: 'off', autocapitalize: 'characters', maxlength: '12', placeholder: T.pin.recoveryPlaceholder, 'aria-label': T.pin.recoveryEnterTitle });
    const msg = h('div', { class: 'pin-msg', role: 'alert' }, note);
    const go = async () => {
      if (await checkCode(input.value)) setupPage('', '', true);
      else { msg.textContent = T.pin.recoveryWrong; input.select(); }
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    show(h('div', { class: 'sheet-body stack pin-page' },
      h('h2', null, T.pin.recoveryEnterTitle), h('p', { class: 'muted' }, T.pin.recoveryEnterHint), input, msg,
      h('button', { class: 'btn big wide', type: 'button', onclick: go }, T.pin.recoveryGo),
      h('button', { class: 'btn secondary wide', type: 'button', onclick: () => enterPage() }, T.pin.cancel)));
    input.focus();
  }

  function enterPage() {
    const forgot = h('button', { class: 'btn secondary wide', type: 'button', onclick: () => recoveryEnterPage() }, T.pin.forgot);
    padPage({ title: T.pin.enterTitle, hint: enterHint || T.pin.enterHint, extra: forgot, onComplete: async (d) => {
      const r = await checkPin(d);
      if (r.ok) { unlock(); onDone(true); return undefined; }
      return r.wait ? T.pin.lockedMsg(r.wait) : T.pin.wrong(r.left);
    } });
  }

  if (await hasPin()) enterPage(); else setupPage();
}

// Asks for the PIN in a pop-up if it is not already open. Resolves true (ok) or false (cancelled).
// If no PIN exists yet, it helps the owner make one first.
export function requirePin({ enterHint, setupHint } = {}) {
  if (isUnlocked()) { renew(); return Promise.resolve(true); }
  return new Promise((resolve) => {
    let ok = false;
    const box = h('div');
    openSheet(box, { label: T.pin.enterTitle, onClose: () => resolve(ok) });
    runPinFlow(box, { cancel: closeTopSheet, enterHint, setupHint, onDone: () => { ok = true; closeTopSheet(); } });
  });
}

// Change the PIN (the Setting screen is already unlocked). Resolves when the pop-up closes.
export function changePinFlow() {
  return new Promise((resolve) => {
    const box = h('div');
    let first = '';
    openSheet(box, { label: T.pin.newPinTitle, onClose: () => { resolve(); } });
    const askNew = (note) => { pinPageSimple(box, T.pin.newPinTitle, T.pin.setupHint, closeTopSheet, async (d) => { first = d; askAgain(); }, note); };
    const askAgain = () => pinPageSimple(box, T.pin.confirmTitle, T.pin.confirmHint, closeTopSheet, async (d) => {
      if (d !== first) { askNew(T.pin.mismatch); return; }
      await savePin(d); // keeps the Recovery Code as it is
      unlock();
      closeTopSheet();
    });
    askNew('');
  });
}

// A tiny pad page used by changePinFlow.
function pinPageSimple(box, title, hint, cancel, onComplete, note = '') {
  let digits = ''; let busy = false;
  const dots = h('div', { class: 'pin-dots', role: 'img', 'aria-label': T.pin.dotsLabel });
  const msg = h('div', { class: 'pin-msg', role: 'status' }, note);
  const paint = () => dots.replaceChildren(...[0, 1, 2, 3].map((i) => h('span', { class: 'pin-dot' + (i < digits.length ? ' on' : '') })));
  const press = async (k) => {
    if (busy) return;
    if (k === 'back') digits = digits.slice(0, -1); else if (digits.length < 4) digits += k;
    paint();
    if (digits.length === 4) { busy = true; const d = digits; await onComplete(d); busy = false; digits = ''; if (box.isConnected) paint(); }
  };
  box.replaceChildren(h('div', { class: 'sheet-body stack pin-page' }, h('h2', null, title), h('p', { class: 'muted' }, hint), dots, msg, pinKeys(press),
    h('button', { class: 'btn secondary wide', type: 'button', onclick: cancel }, T.pin.cancel)));
  paint();
  return msg;
}

// A new Recovery Code (the Setting screen is already unlocked). Resolves when the pop-up closes.
export function newCodeFlow() {
  return new Promise((resolve) => {
    const code = newCode();
    openSheet(h('div', { class: 'sheet-body stack pin-page' },
      h('h2', null, T.pin.recoveryTitle), h('p', null, T.pin.recoveryHint), h('div', { class: 'code-box', role: 'status' }, code),
      h('button', { class: 'btn big wide', type: 'button', onclick: async () => { await saveCode(code); closeTopSheet(); } }, T.pin.recoveryWritten),
      h('button', { class: 'btn secondary wide', type: 'button', onclick: closeTopSheet }, T.pin.cancel)),
    { label: T.pin.recoveryTitle, onClose: resolve });
  });
}
