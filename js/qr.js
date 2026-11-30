// The owner's payment QR (any bank or e-wallet). One picture and an optional name, saved on this device only.
// The picture is made smaller first, so it stays light and still scans.
import { getMeta, setMeta, delMeta } from './db.js';
import { cleanQr, QR_MAX_CHARS } from './backup.js';

const KEY = 'qr';
const MAX_SIDE = 720;

export async function getQr() {
  try { return cleanQr(await getMeta(KEY)); } catch { return null; }
}
export const saveQr = (qr) => {
  const q = cleanQr(qr);
  return q ? setMeta(KEY, q) : Promise.reject(new Error('BAD_QR'));
};
export const clearQr = () => delMeta(KEY);

// file (a picture the owner chose) -> small PNG as text. Rejects when the file is not a picture.
export async function pictureToQr(file) {
  if (!file || !/^image\//.test(file.type || '')) throw new Error('NOT_IMAGE');
  const bmp = await createImageBitmap(file);
  try {
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), hgt = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = hgt;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, hgt); // a QR with a see-through background must stay readable
    g.drawImage(bmp, 0, 0, w, hgt);
    let img = c.toDataURL('image/png');
    if (img.length > QR_MAX_CHARS) img = c.toDataURL('image/jpeg', 0.9); // a busy picture: JPEG is lighter
    if (img.length > QR_MAX_CHARS) throw new Error('TOO_BIG');
    return img;
  } finally { if (bmp.close) bmp.close(); }
}
