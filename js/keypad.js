// On-screen number pad shared by Payment and Receive Payment. No phone keyboard needed (big keys, seniors-friendly).
import { h } from './ui.js';
import { toCentavos } from './money.js';
import { T } from './text.js';

// What the typed amount becomes after one key. Never allows more than 2 decimals or a non-number.
export function nextAmount(text, key) {
  if (key === 'back') return text.slice(0, -1);
  if (key === 'clear') return '';
  if (key === '.') return text.includes('.') ? text : (text || '0') + '.';
  const next = text === '0' ? key : text + key;
  return toCentavos(next) !== null ? next : text;
}

export function keypadEl(onKey) {
  const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'back'];
  return h('div', { class: 'keypad' }, keys.map((k) =>
    h('button', { class: 'key', type: 'button', 'aria-label': k === 'back' ? T.pay.deleteDigit : k, onclick: () => onKey(k) }, k === 'back' ? '⌫' : k)));
}

// Computer keyboard: digits, dot, Backspace, Enter, Escape. Ignored while typing in a text box (like the customer name).
export function attachKeyboard(onKey, { onEnter, onEscape } = {}) {
  const handler = (ev) => {
    if (ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
    if (/^[0-9]$/.test(ev.key)) onKey(ev.key);
    else if (ev.key === '.') onKey('.');
    else if (ev.key === 'Backspace') onKey('back');
    else if (ev.key === 'Enter' && onEnter) { ev.preventDefault(); onEnter(); }
    else if (ev.key === 'Escape' && onEscape) onEscape();
  };
  document.addEventListener('keydown', handler);
  return () => document.removeEventListener('keydown', handler);
}
