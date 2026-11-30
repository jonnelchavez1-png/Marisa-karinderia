// HOME screen: a picture, the shop name and one button "Mag-sign in". The button asks for the PIN (the password).
// First time (no PIN yet) it helps the owner make one. Once in, the app stays open until it is closed or "Mag-sign out".
import { h, openSheet, closeTopSheet } from './ui.js';
import { runPinFlow, requirePin, lockNow } from './pin.js';
import { T } from './text.js';

const KEY = 'marisa.in'; // sessionStorage: kept when the page reloads, gone when the app is closed

export function signedIn() {
  try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; }
}
function mark(on) {
  try { if (on) sessionStorage.setItem(KEY, '1'); else sessionStorage.removeItem(KEY); } catch { /* fine */ }
}

// Shows the Home screen and resolves when the person has signed in.
export function showHome() {
  return new Promise((resolve) => {
    document.getElementById('home')?.remove();
    const btn = h('button', { class: 'btn big home-btn', type: 'button', id: 'sign-in', onclick: async () => {
      // requirePin opens the PIN pad in a pop-up; it makes a new PIN first if there is none.
      if (await requirePin({ enterHint: T.home.enterHint, setupHint: T.home.setupHint })) {
        mark(true);
        home.classList.add('leaving');
        setTimeout(() => { home.remove(); resolve(); }, 180);
      }
    } }, T.home.signIn);
    const home = h('main', { class: 'home', id: 'home', 'aria-label': T.appName },
      h('div', { class: 'home-top' },
        h('img', { src: '/icons/icon-192.png', alt: '', width: 44, height: 44 }),
        h('h1', null, T.appName),
        h('p', null, T.home.tagline)),
      h('div', { class: 'home-mid' }, btn));
    document.body.append(home);
  });
}

// Back to Home. The PIN is asked again to come in.
export function signOut() {
  mark(false);
  lockNow();
  return showHome();
}
