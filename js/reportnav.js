// The Buod | Talaan switch at the top of the Ulat tab. Both are plain links, so the Back button and the old addresses keep working.
import { h } from './ui.js';
import { T } from './text.js';

export function reportSwitch(active) {
  const link = (id) => h('a', { class: 'seg-link' + (active === id ? ' on' : ''), href: '#/' + id, 'data-view': id, 'aria-current': active === id ? 'page' : null }, T.tabs[id]);
  return h('nav', { class: 'segmented report-switch', 'aria-label': T.reportSwitch }, link('dashboard'), link('records'));
}
