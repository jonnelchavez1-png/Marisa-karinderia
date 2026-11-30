// "Install App" button support. Chrome on Android offers the install prompt through the beforeinstallprompt event.
let deferred = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

export const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !isInstalled();

export const canInstall = () => !!deferred && !isInstalled();

export function onInstallChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export async function promptInstall() {
  if (!deferred) return 'unavailable';
  const ev = deferred;
  deferred = null;
  notify();
  ev.prompt();
  const choice = await ev.userChoice.catch(() => ({ outcome: 'dismissed' }));
  return choice.outcome;
}

window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault(); // keep it, so our own button can show it
  deferred = ev;
  notify();
});
window.addEventListener('appinstalled', () => { deferred = null; notify(); });
