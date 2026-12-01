// Direct ESC/POS printing through a serial port exposed by the browser.
// On Windows, pair the RP21 first and select its Bluetooth COM port here.
// Android PWA browsers do not expose Bluetooth Classic SPP; use system printing there.
let activePort = null;
const listeners = new Set();
const notify = (reason = 'state') => listeners.forEach((fn) => { try { fn(printerConnected(), reason); } catch { /* listener isolation */ } });

export function onPrinterChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

if (typeof navigator !== 'undefined' && navigator.serial) {
  navigator.serial.addEventListener('disconnect', (event) => {
    if (activePort && event.target === activePort) {
      activePort = null;
      notify('lost');
    }
  });
}

export function serialPrintingAvailable() {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}
export function printerConnected() {
  return !!(activePort && activePort.writable);
}

export async function connectPrinter() {
  if (!serialPrintingAvailable()) throw new Error('SERIAL_UNAVAILABLE');
  // Must be called directly from a user click so the browser can show its port chooser.
  const port = await navigator.serial.requestPort();
  await port.open({ baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none', bufferSize: 256 });
  activePort = port;
  notify('connected');
  return 'Serial / Bluetooth printer';
}

export async function disconnectPrinter() {
  const port = activePort;
  activePort = null;
  if (port) {
    try { await port.close(); } catch { /* already closed */ }
  }
  notify('disconnected');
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

function receiptLines(root) {
  const lines = [];
  const walk = (el) => {
    if (!el || el.nodeType !== 1) return;
    const cls = el.classList;
    if (cls.contains('rc-hr')) { lines.push('--------------------------------'); return; }
    if (cls.contains('rc-line')) {
      const spans = [...el.children].filter((child) => child.tagName === 'SPAN');
      const left = (spans[0]?.textContent || '').replace(/\u20b1/g, 'PHP ');
      const right = (spans[1]?.textContent || '').replace(/\u20b1/g, 'PHP ');
      const leftLines = wrapLine(left);
      if (right && leftLines.length === 1 && leftLines[0].length + right.length < 32) {
        lines.push(leftLines[0] + ' '.repeat(Math.max(1, 32 - leftLines[0].length - right.length)) + right);
      } else {
        lines.push(...leftLines);
        if (right) lines.push(...wrapLine(right));
      }
      return;
    }
    if (['rc-shop', 'rc-center', 'rc-title', 'rc-sub', 'rc-void', 'rc-note'].some((name) => cls.contains(name))) {
      const value = (el.innerText || el.textContent || '').replace(/\u20b1/g, 'PHP ').trim();
      if (value) lines.push(...wrapLine(value));
      return;
    }
    for (const child of el.children) walk(child);
  };
  walk(root);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function sendReceiptToPrinter(node) {
  if (!printerConnected()) return false;
  const raw = receiptLines(node);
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
