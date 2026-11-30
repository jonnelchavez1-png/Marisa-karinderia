// A pop-up that asks for a written reason (needed for I-void and Mag-refund). Resolves the reason text, or null if cancelled.
import { h, openSheet, closeTopSheet } from './ui.js';
import { T } from './text.js';

// chips: quick reasons to tap. The person can still type their own.
export function askReason({ title, message, extra, chips = [], label, placeholder, confirm, danger = false }) {
  return new Promise((resolve) => {
    let answer = null;
    const input = h('input', { id: 'reason', class: 'text-input', type: 'text', maxlength: '120', autocomplete: 'off', placeholder: placeholder || T.refund.reasonPlaceholder });
    const err = h('div', { class: 'pin-msg', role: 'alert' });
    const go = () => {
      const text = input.value.replace(/\s+/g, ' ').trim();
      if (!text) { err.textContent = T.refund.needReason; input.focus(); return; }
      answer = text;
      closeTopSheet();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    openSheet(
      h('div', { class: 'sheet-body stack' },
        h('h2', null, title),
        message ? h('p', null, message) : null,
        extra || null,
        h('label', { for: 'reason', class: 'label' }, label || T.refund.reasonLabel),
        chips.length ? h('div', { class: 'row wrap' }, chips.map((c) => h('button', { class: 'chip', type: 'button', onclick: () => { input.value = c; err.textContent = ''; input.focus(); } }, c))) : null,
        input, err,
        h('div', { class: 'row end' },
          h('button', { class: 'btn secondary big', type: 'button', onclick: closeTopSheet }, T.pin.cancel),
          h('button', { class: 'btn big' + (danger ? ' danger' : ''), type: 'button', onclick: go }, confirm))),
      { label: title, onClose: () => resolve(answer) });
    input.focus();
  });
}
