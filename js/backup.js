// Backup file: build it, check it, and know when a new one is due. No screens and no database here (so it is easy to test).
// The PIN is NOT saved in a backup (the file may be shared by chat). Restore keeps the PIN of this device.

export const APP_VERSION = '1.6.0';
export const BACKUP_APP = 'marisa-pos';
export const BACKUP_FORMAT = 1;
export const BACKUP_DAYS = 30; // remind after a month
export const DATA_STORES = ['sales', 'menu', 'expenses', 'customers', 'payments', 'refunds'];
export const SAVED_META = ['saleCounter', 'print', 'qr']; // the only meta rows that travel in a backup
const MAX_BYTES = 40 * 1024 * 1024;

export function makeBackup({ stores, meta, version, now = Date.now() }) {
  return { app: BACKUP_APP, format: BACKUP_FORMAT, appVersion: version, exportedAt: now, stores, meta };
}

export const backupFileName = (ymd) => `marisa-backup-${ymd}.json`;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const str = (v) => typeof v === 'string';

// The owner's payment QR: { label, img } with img a small picture saved as text (a data address). Anything else is nothing.
export const QR_MAX_CHARS = 1500000;
export function cleanQr(v) {
  if (!v || typeof v !== 'object' || !str(v.img)) return null;
  if (v.img.length > QR_MAX_CHARS || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v.img)) return null;
  return { label: str(v.label) ? v.label.replace(/\s+/g, ' ').trim().slice(0, 30) : '', img: v.img };
}

// Returns { ok: true, counts, exportedAt } or { ok: false, why }. Nothing is changed by checking.
export function checkBackup(text) {
  if (!str(text) || text.length > MAX_BYTES) return { ok: false, why: 'size' };
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, why: 'json' }; }
  if (!isObj(data) || data.app !== BACKUP_APP) return { ok: false, why: 'app' };
  if (data.format !== BACKUP_FORMAT) return { ok: false, why: 'format' };
  if (!isObj(data.stores)) return { ok: false, why: 'shape' };
  for (const name of DATA_STORES) if (!Array.isArray(data.stores[name])) return { ok: false, why: 'shape' };
  const S = data.stores;
  const bad = (rows, test) => rows.some((r) => !isObj(r) || !test(r));
  if (bad(S.sales, (r) => Number.isInteger(r.no) && r.no > 0 && str(r.uid) && str(r.date) && Array.isArray(r.items) && num(r.totalC) && num(r.paidC) && num(r.balanceC)
    && r.items.every((i) => isObj(i) && str(i.name) && num(i.priceC) && num(i.qty)))) return { ok: false, why: 'sales' };
  if (bad(S.menu, (r) => str(r.id) && str(r.name) && num(r.priceC))) return { ok: false, why: 'menu' };
  if (bad(S.expenses, (r) => str(r.id) && num(r.amountC) && str(r.date))) return { ok: false, why: 'expenses' };
  if (bad(S.customers, (r) => str(r.ckey) && str(r.name))) return { ok: false, why: 'customers' };
  if (bad(S.payments, (r) => str(r.uid) && num(r.amountC))) return { ok: false, why: 'payments' };
  if (bad(S.refunds, (r) => str(r.uid))) return { ok: false, why: 'refunds' };
  if (new Set(S.sales.map((r) => r.no)).size !== S.sales.length || new Set(S.sales.map((r) => r.uid)).size !== S.sales.length) return { ok: false, why: 'sales' };
  const meta = {};
  if (isObj(data.meta)) for (const k of SAVED_META) if (k in data.meta) meta[k] = data.meta[k];
  if ('qr' in meta) { const q = cleanQr(meta.qr); if (q) meta.qr = q; else delete meta.qr; } // a damaged QR is left out, the rest is restored
  const counts = Object.fromEntries(DATA_STORES.map((n) => [n, S[n].length]));
  return { ok: true, counts, exportedAt: num(data.exportedAt) ? data.exportedAt : null, stores: S, meta };
}

// Is a new backup due? lastBackup / installedAt are millisecond times (or undefined).
export function backupDue({ lastBackup, installedAt, now = Date.now(), days = BACKUP_DAYS }) {
  const since = num(lastBackup) ? lastBackup : num(installedAt) ? installedAt : null;
  if (since == null) return false;
  return now - since >= days * 86400000;
}
export function daysSince(ts, now = Date.now()) { return num(ts) ? Math.max(0, Math.floor((now - ts) / 86400000)) : null; }
