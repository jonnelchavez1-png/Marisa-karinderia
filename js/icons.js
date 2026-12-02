// Simple line icons (no emoji, no files to load). Drawn as inline SVG; colour follows the text colour.
const NS = 'http://www.w3.org/2000/svg';
const PATHS = {
  sell: ['M6 8h12l1 12H5L6 8z', 'M9 8a3 3 0 0 1 6 0'],
  foods: ['M3 12h18a9 9 0 0 1-18 0z', 'M9 8.5c0-1.4 1-1.4 1-2.8', 'M14 8.5c0-1.4 1-1.4 1-2.8'],
  ulam: ['M4 13h16a8 8 0 0 1-16 0z', 'M12 5c1.5 1.5 2 2.5 2 4', 'M9 8c-1-1-1-2 0-3'],
  rice: ['M3 13h18a9 9 0 0 1-18 0z', 'M7 10c0-2 2-3 5-3s5 1 5 3'],
  drink: ['M6 4h12l-1 16H7L6 4z', 'M8 9h8', 'M14 4l2-2'],
  goods: ['M4 9h16l-1 11H5L4 9z', 'M8 9l2-5h4l2 5'],
  other: ['M5 5h14v14H5z', 'M9 9h6', 'M9 13h6'],
  report: ['M5 20v-7', 'M12 20V5', 'M19 20V10'],
  settings: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 4.5v5', 'M9 14.5v5'],
  calendar: ['M4 6h16v14H4z', 'M4 10.5h16', 'M8 3.5v4', 'M16 3.5v4'],
  chevron: ['M6 9l6 6 6-6'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
  alert: ['M12 4l9 16H3L12 4z', 'M12 10v4', 'M12 17v.5'],
  print: ['M7 9V4h10v5', 'M7 17H4v-7h16v7h-3', 'M7 14h10v6H7z'],
  download: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'],
  cash: ['M3 7h18v10H3z', 'M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', 'M6.5 10.5v3', 'M17.5 10.5v3'],
  utang: ['M6 3.5h12v17H6z', 'M9 8h6', 'M9 12h6', 'M9 16h3'],
  qr: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h2v2h-2z', 'M18 14h2', 'M14 18h2v2h4v-4'],
  trash: ['M5 7h14', 'M10 7V4.5h4V7', 'M7 7l1 13h8l1-13', 'M10.5 11v6', 'M13.5 11v6'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  chevronUp: ['M6 15l6-6 6 6'],
  wallet: ['M3 7h16a2 2 0 0 1 2 2v9H5a2 2 0 0 1-2-2V7z', 'M3 7l2-3h12', 'M16 13h2'],
  trend: ['M4 18l5-6 4 3 7-9', 'M15 6h5v5'],
  receipt: ['M6 3.5h12v17l-3-2-3 2-3-2-3 2v-17z', 'M9 8h6', 'M9 12h6'],
  basket: ['M4 10h16l-1.5 9h-13L4 10z', 'M8 10l3-5', 'M16 10l-3-5'],
  cart: ['M3 4h2.5l2 11h10l2-8H7', 'M9.5 19.5h.5', 'M16.5 19.5h.5'],
  flame: ['M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 2 1.5 2C10.5 8 11 5 12 3z'],
  bus: ['M5 5h14v12H5z', 'M5 11h14', 'M8 20v-3', 'M16 20v-3', 'M8 14h.5', 'M15.5 14h.5'],
  box: ['M4 8l8-4 8 4v9l-8 4-8-4V8z', 'M4 8l8 4 8-4', 'M12 12v9'],
  bolt: ['M13 3L5 13h6l-1 8 8-10h-6l1-8z'],
  dots: ['M6 12h.01', 'M12 12h.01', 'M18 12h.01'],
};

export function icon(name, size = 24) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'icon');
  for (const d of PATHS[name] || []) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}
