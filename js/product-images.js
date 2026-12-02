// Photos for actual cooked karinderia dishes only. Raw vegetables and grocery items are intentionally excluded.
const PHOTOS = {
  'regular ulam': 'regular-ulam.jpg',
  'adobo': 'pork-adobo.jpg',
  'pork adobo': 'pork-adobo.jpg',
  'adobong baboy': 'adobong-baboy.jpg',
  'adobong manok': 'adobong-manok.jpg',
  'adobong pusit': 'adobong-pusit.jpg',
  'sinigang': 'pork-sinigang.jpg',
  'pork sinigang': 'pork-sinigang.jpg',
  'sinigang na isda': 'sinigang-na-isda.jpg',
  'bulalo': null,
  'nilaga': null,
  'pork nilaga': null,
  'menudo': 'pork-menudo.jpg',
  'pork menudo': 'pork-menudo.jpg',
  'kaldereta': 'beef-caldereta.jpg',
  'beef caldereta': 'beef-caldereta.jpg',
  'beef mechado': 'beef-mechado.jpg',
  'mechado': 'beef-mechado.jpg',
  'bistek tagalog': 'bistek-tagalog.jpg',
  'tinola': 'chicken-tinola.jpg',
  'chicken tinola': 'chicken-tinola.jpg',
  'chicken afritada': 'chicken-afritada.jpg',
  'chicken curry': 'chicken-curry.jpg',
  'fried chicken': 'fried-chicken.jpg',
  'pork giniling': 'pork-giniling.jpg',
  'lechon kawali': 'lechon-kawali.jpg',
  'pork bbq': 'pork-bbq.jpg',
  'tapa': 'tapa.jpg',
  'fried pork chop': 'fried-pork-chop.jpg',
  'dinuguan': 'dinuguan.jpg',
  'paksiw na pata': 'paksiw-na-pata.jpg',
  'pritong isda': 'pritong-isda.jpg',
  'paksiw na isda': 'paksiw-na-isda.jpg',
  'escabeche': 'escabeche.jpg',
  'fried tilapia': 'fried-tilapia.jpg',
  'fried galunggong': 'fried-galunggong.jpg',
  'sardinas with egg': 'sardinas-with-egg.jpg',
  'ginataang isda': 'ginataang-isda.jpg',
  'ginataang hipon': 'ginataang-hipon.jpg',
  'ginisang gulay': 'ginisang-gulay.jpg',
  'pinakbet': 'pinakbet.jpg',
  'chopsuey': 'chopsuey.jpg',
  'ginisang ampalaya': 'ginisang-ampalaya.jpg',
  'ginisang pechay': 'ginisang-pechay.jpg',
  'ginisang repolyo': 'ginisang-repolyo.jpg',
  'ginisang sitaw': 'ginisang-sitaw.jpg',
  'tortang talong': 'tortang-talong.jpg',
  'ginataang kalabasa at sitaw': 'ginataang-kalabasa-at-sitaw.jpg',
  'laing': 'laing.jpg',
  'monggo': 'monggo.jpg',
  'ginisang sayote': 'ginisang-sayote.jpg',
  'kanin': 'kanin.jpg',
  'sinangag': 'sinangag.jpg'
};

export function productPhoto(name) {
  const key = String(name || '').trim().toLowerCase();
  const file = PHOTOS[key];
  return file ? '/img/products/' + file : null;
}

export const PRODUCT_PHOTO_FILES = [...new Set(Object.values(PHOTOS).filter(Boolean))];
