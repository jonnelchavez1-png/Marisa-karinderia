// Shared local photo lookup for the Benta and Pagkain screens.
// The sprite is bundled with the app, so photos work offline and never depend on third-party hosts.
const POSITIONS = { regular:0, rice:1, sinigang:2, bulalo:3, nilaga:4, adobo:5, menudo:6, kaldereta:7, tinola:8, fish:9, vegetables:10, pinakbet:11, friedRice:12, softdrink:13, water:14, icedTea:15, coffeeSachet:16, egg:17, oilTingi:18, oilBottle:19, soy:20, vinegarTingi:21, vinegarBottle:22, fishSauce:23, pantry:24 };
function photoIndex(name, category) {
  const n = String(name || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();
  if (n.includes('sinigang')) return POSITIONS.sinigang;
  if (n.includes('bulalo')) return POSITIONS.bulalo;
  if (n.includes('nilaga')) return POSITIONS.nilaga;
  if (n.includes('adobo')) return POSITIONS.adobo;
  if (n.includes('menudo')) return POSITIONS.menudo;
  if (n.includes('kaldereta')) return POSITIONS.kaldereta;
  if (n.includes('tinola')) return POSITIONS.tinola;
  if (n.includes('pritong isda') || n.includes('fried fish') || n.includes('isda')) return POSITIONS.fish;
  if (n.includes('ginisang gulay') || n.includes('vegetable')) return POSITIONS.vegetables;
  if (n.includes('pinakbet')) return POSITIONS.pinakbet;
  if (n.includes('sinangag') || n.includes('fried rice')) return POSITIONS.friedRice;
  if (n.includes('kape') || n.includes('coffee')) return POSITIONS.coffeeSachet;
  if (n.includes('softdrink') || n.includes('soft drink') || n.includes('mismo') || n.includes('soda')) return POSITIONS.softdrink;
  if (n.includes('iced tea') || n.includes('ice tea')) return POSITIONS.icedTea;
  if (n.includes('tubig') || n.includes('water')) return POSITIONS.water;
  if (n.includes('itlog') || n.includes('egg')) return POSITIONS.egg;
  if (n.includes('mantika') || n.includes('cooking oil')) return /1\\s*litro|1l|bote|litre|liter/.test(n) ? POSITIONS.oilBottle : POSITIONS.oilTingi;
  if (n.includes('toyo') || n.includes('soy sauce')) return POSITIONS.soy;
  if (n.includes('suka') || n.includes('vinegar')) return /bote|bottle/.test(n) ? POSITIONS.vinegarBottle : POSITIONS.vinegarTingi;
  if (n.includes('patis') || n.includes('fish sauce')) return POSITIONS.fishSauce;
  if (n.includes('ketchup') || n.includes('asin') || n.includes('salt') || n.includes('asukal') || n.includes('sugar') || n.includes('noodles')) return POSITIONS.pantry;
  if (n.includes('kanin') || n.includes('rice')) return POSITIONS.rice;
  if (n.includes('regular ulam') || n.includes('ulam')) return POSITIONS.regular;
  return ({ ulam:POSITIONS.regular, kanin:POSITIONS.rice, inumin:POSITIONS.softdrink, paninda:POSITIONS.pantry, iba:POSITIONS.regular })[category] ?? POSITIONS.regular;
}
export function productPhotoStyle(name, category) {
  const index = photoIndex(name, category), col = index % 5, row = Math.floor(index / 5);
  return 'background-position:' + (col * 25) + '% ' + (row * 25) + '%';
}
