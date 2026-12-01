// Direct ESC/POS printing through a serial port exposed by the browser.
// On Windows, pair the RP21 first and select its Bluetooth COM port here.
// Android PWA browsers do not expose Bluetooth Classic SPP; use system printing there.
let activePort = null;
let activeLabel = '';

export function serialPrintingAvailable() {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}
export function printerConnected() {
  return !!(activePort && activePort.writable);
}
export function printerLabel() {
  return activeLabel;
}

export async function connectPrinter() {
  if (!serialPrintingAvailable()) throw new Error('SERIAL_UNAVAILABLE');
  // Must be called directly from a user click so the browser can show its port chooser.
  const port = await navigator.serial.requestPort();
  await port.open({ baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none', bufferSize: 256 });
  activePort = port;
  activeLabel = 'Serial / Bluetooth printer';
  return activeLabel;
}

export async function disconnectPrinter() {
  const port = activePort;
  activePort = null;
  activeLabel = '';
  if (port) {
    try { await port.close(); } catch { /* already closed */ }
  }
}

function wrapLine(value, width = 32) {
  const words = String(value || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let line = '';
  for (const word of words) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= width) line += ' ' + word;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

export async function sendReceiptToPrinter(node) {
  if (!printerConnected()) return false;
  const raw = (node && (node.innerText || node.textContent) || '')
    .replace(/\r/g, '')
    .split('\n')
    .flatMap((line) => wrapLine(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const body = new TextEncoder().encode(raw + '\n\n\n');
  const bytes = new Uint8Array(2 + body.length + 1);
  bytes.set([0x1b, 0x40], 0); // ESC @: initialize printer
  bytes.set(body, 2);
  bytes[bytes.length - 1] = 0x0a; // feed; no cutter command
  const writer = activePort.writable.getWriter();
  try {
    await writer.write(bytes);
    return true;
  } catch (error) {
    await disconnectPrinter();
    throw error;
  } finally {
    writer.releaseLock();
  }
}
