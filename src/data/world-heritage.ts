/**
 * UNESCO World Heritage sites Andy and Beth have been to.
 *
 * Matched on 2026-12-20 against the official list (whc.unesco.org/en/list/xml,
 * 1,273 sites then): every pinned entry, travel-log place and map photo was
 * checked against each site's coordinates, the writing was searched for site
 * names, and each candidate was read and judged; the twelve the writing could
 * not settle Andy confirmed. `entries` are the entries written at the site; they
 * carry the 'unesco' tag. A site with none is known from the travel log or a
 * photo. `id` is the UNESCO id: whc.unesco.org/en/list/<id>.
 *
 * To add one: append it here, and tag any entry written there.
 */

export interface HeritageSite {
  id: number;
  name: string;
  /** ISO alpha-2 of the country they were in. */
  country: string;
  kind: 'cultural' | 'natural' | 'mixed';
  /** When they were there: 'YYYY' or 'YYYY-MM'. */
  when: string;
  /** trip/slug of each entry written at the site. */
  entries: string[];
}

/** Sites on the World Heritage List when this was matched. */
export const LIST_SIZE = 1273;

export const WORLD_HERITAGE: HeritageSite[] = [
  { id: 616, name: "Historic Centre of Prague", country: 'CZ', kind: 'cultural', when: '1988-08', entries: [] },
  { id: 600, name: "Paris, Banks of the Seine", country: 'FR', kind: 'cultural', when: '2005-07', entries: [] },
  { id: 764, name: "Belize Barrier Reef Reserve System", country: 'BZ', kind: 'natural', when: '2006-03', entries: ["guatemalabelize2012/narcing-out-at-135ft"] },
  { id: 668, name: "Angkor", country: 'KH', kind: 'cultural', when: '2007-12', entries: [] },
  { id: 479, name: "Town of Luang Prabang", country: 'LA', kind: 'cultural', when: '2007-12', entries: [] },
  { id: 1670, name: "Sacred Ensembles of the Hoysalas", country: 'IN', kind: 'cultural', when: '2009-07', entries: ["india-sjsu-trip-2009/weekend-trip-to-belur"] },
  { id: 170, name: "Medina of Fez", country: 'MA', kind: 'cultural', when: '2009-12', entries: [] },
  { id: 331, name: "Medina of Marrakesh", country: 'MA', kind: 'cultural', when: '2009-12', entries: [] },
  { id: 1714, name: "Beijing Central Axis: A Building Ensemble Exhibiting the Ideal Order of the Chinese Capital", country: 'CN', kind: 'cultural', when: '2011-03', entries: ["china-2011/no-google-in-china-wtf-31811"] },
  { id: 439, name: "Imperial Palaces of the Ming and Qing Dynasties in Beijing and Shenyang", country: 'CN', kind: 'cultural', when: '2011-03', entries: ["china-2011/no-google-in-china-wtf-31811"] },
  { id: 1248, name: "South China Karst", country: 'CN', kind: 'natural', when: '2011-03', entries: ["china-2011/the-yellow-ones-are-good-for-eating"] },
  { id: 881, name: "Temple of Heaven: an Imperial Sacrificial Altar in Beijing", country: 'CN', kind: 'cultural', when: '2011-03', entries: [] },
  { id: 438, name: "The Great Wall", country: 'CN', kind: 'cultural', when: '2011-03', entries: ["china-2011/the-great-wall-in-heals-skirt-32011"] },
  { id: 2, name: "City of Quito", country: 'EC', kind: 'cultural', when: '2011-05', entries: ["ecuador-galapagos-bolivia-peru-macchu-picchu-2011/and-we-made-it"] },
  { id: 1, name: "Galápagos Islands", country: 'EC', kind: 'natural', when: '2011-05', entries: ["ecuador-galapagos-bolivia-peru-macchu-picchu-2011/back-to-land", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/diving-on-famous-darwin-island-6311", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/frigate-birds-and-100-hammerheads-oh-my", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/galapagos-bound-53011", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/i-going-to-be-dive-bum-forever", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/i-officially-not-afraid-of-sharks", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/swimming-in-school-of-hammerheads-6211", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/why-won-ground-stop-moving-6511"] },
  { id: 273, name: "City of Cuzco", country: 'PE', kind: 'cultural', when: '2011-06', entries: ["ecuador-galapagos-bolivia-peru-macchu-picchu-2011/rest-before-final-adventure", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/we-made-it-across-border-to-peru"] },
  { id: 274, name: "Historic Sanctuary of Machu Picchu", country: 'PE', kind: 'mixed', when: '2011-06', entries: ["ecuador-galapagos-bolivia-peru-macchu-picchu-2011/day3-and-it-most-beautiful-day-yet-62311", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/here-we-come-inca-trail-62111", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/i-might-die-62211", "ecuador-galapagos-bolivia-peru-macchu-picchu-2011/machu-picchu-incredible-end-to-amazing"] },
  { id: 64, name: "Tikal National Park", country: 'GT', kind: 'mixed', when: '2012-07', entries: ["guatemalabelize2012/guatemala-is-little-piece-of-paradise"] },
  { id: 65, name: "Antigua Guatemala", country: 'GT', kind: 'cultural', when: '2012-12', entries: ["centralamerica2012/1217-worst-birthday-ever", "centralamerica2012/oh-today-i-chuck-this-one-to-travel-gods"] },
  { id: 1236, name: "León Cathedral", country: 'NI', kind: 'cultural', when: '2012-12', entries: ["centralamerica2012/kickin-it-in-leon"] },
  { id: 1604, name: "Vatnajökull National Park - Dynamic Nature of Fire and Ice", country: 'IS', kind: 'natural', when: '2013-08', entries: ["iceland-germany-austria-croatia-bosnia-2013/big-events"] },
  { id: 1152, name: "Þingvellir National Park", country: 'IS', kind: 'cultural', when: '2013-08', entries: ["iceland-germany-austria-croatia-bosnia-2013/diving-between-tectonic-plates-in-35", "iceland-germany-austria-croatia-bosnia-2013/huge-waterfalls-israeli-and-wet-pants"] },
  { id: 97, name: "Historical Complex of Split with the Palace of Diocletian", country: 'HR', kind: 'cultural', when: '2013-09', entries: ["iceland-germany-austria-croatia-bosnia-2013/paradise-in-croatia"] },
  { id: 95, name: "Old City of Dubrovnik", country: 'HR', kind: 'cultural', when: '2013-09', entries: ["iceland-germany-austria-croatia-bosnia-2013/paradise-in-croatia"] },
  { id: 394, name: "Venice and its Lagoon", country: 'IT', kind: 'cultural', when: '2013-09', entries: ["iceland-germany-austria-croatia-bosnia-2013/more-pizza-pasta-and-san-marcos-in"] },
  { id: 404, name: "Acropolis, Athens", country: 'GR', kind: 'cultural', when: '2014-06', entries: ["greecelittlerussia2014/athens-and-lots-of-history-check"] },
  { id: 393, name: "Archaeological Site of Delphi", country: 'GR', kind: 'cultural', when: '2014-06', entries: ["greecelittlerussia2014/we-can-walk-69"] },
  { id: 545, name: "Kremlin and Red Square, Moscow", country: 'RU', kind: 'cultural', when: '2014-06', entries: ["greecelittlerussia2014/time-with-rooskies-618"] },
  { id: 455, name: "Meteora", country: 'GR', kind: 'mixed', when: '2014-06', entries: ["greecelittlerussia2014/we-can-walk-69"] },
  { id: 1719, name: "The wider area of Mount Olympus", country: 'GR', kind: 'mixed', when: '2014-06', entries: ["greecelittlerussia2014/major-hiking-day-68", "greecelittlerussia2014/mt-olympus"] },
  { id: 145, name: "Los Glaciares National Park", country: 'AR', kind: 'natural', when: '2014-12', entries: ["patagoniaspectacular2015/glacier-grande-and-laguna-torre-from-el", "patagoniaspectacular2015/it-at-fitz-roy-kinda-morning-1230", "patagoniaspectacular2015/the-quest-for-piedras-blancas"] },
  { id: 121, name: "Kathmandu Valley", country: 'NP', kind: 'cultural', when: '2015-11', entries: ["nepal-tibet-india-golden-triangle-2015/a-day-w-few-plans-turned-out-to-be", "nepal-tibet-india-golden-triangle-2015/i-gonna-need-some-fresh-air-1130", "nepal-tibet-india-golden-triangle-2015/temples-juju-dhau-and-tick-in-my-arm"] },
  { id: 284, name: "Chitwan National Park", country: 'NP', kind: 'natural', when: '2015-12', entries: ["nepal-tibet-india-golden-triangle-2015/rhinos-and-tick-in-my-eye-1220"] },
  { id: 707, name: "Historic Ensemble of the Potala Palace, Lhasa", country: 'CN', kind: 'cultural', when: '2015-12', entries: ["nepal-tibet-india-golden-triangle-2015/happy-new-year-tibetan-style-1231-11", "nepal-tibet-india-golden-triangle-2015/yak-butter-tea-and-armed-oppression-1227"] },
  { id: 251, name: "Agra Fort", country: 'IN', kind: 'cultural', when: '2016-01', entries: [] },
  { id: 247, name: "Hill Forts of Rajasthan", country: 'IN', kind: 'cultural', when: '2016-01', entries: ["nepal-tibet-india-golden-triangle-2015/pink-city-monkeys-19", "nepal-tibet-india-golden-triangle-2015/sleeping-under-desert-stars-113"] },
  { id: 1605, name: "Jaipur City, Rajasthan", country: 'IN', kind: 'cultural', when: '2016-01', entries: ["nepal-tibet-india-golden-triangle-2015/pink-city-monkeys-19"] },
  { id: 252, name: "Taj Mahal", country: 'IN', kind: 'cultural', when: '2016-01', entries: ["nepal-tibet-india-golden-triangle-2015/taj-check-1st-stomach-revolt-check-17"] },
  { id: 1338, name: "The Jantar Mantar, Jaipur", country: 'IN', kind: 'cultural', when: '2016-01', entries: ["nepal-tibet-india-golden-triangle-2015/pink-city-monkeys-19"] },
  { id: 308, name: "Yosemite National Park", country: 'US', kind: 'natural', when: '2016-07', entries: [] },
  { id: 971, name: "Churches of Chiloé", country: 'CL', kind: 'cultural', when: '2016-12', entries: ["patagoniapt2andcolumbia2017/the-first-plate-o-meat-in-chilean"] },
  { id: 285, name: "Port, Fortresses and Group of Monuments, Cartagena", country: 'CO', kind: 'cultural', when: '2016-12', entries: ["patagoniapt2andcolumbia2017/cartegena-street-food-beers-during-mass", "patagoniapt2andcolumbia2017/the-last-8-bed-hostel-hopefully-ever-13"] },
  { id: 609, name: "Komodo National Park", country: 'ID', kind: 'natural', when: '2017-04', entries: ["seasiamikerachwedding2017/manta-rays-and-other-amazing-things-in", "seasiamikerachwedding2017/more-spectacular-diving-adjusting-to"] },
  { id: 403, name: "Kilimanjaro National Park", country: 'TZ', kind: 'natural', when: '2018-09', entries: ["africa-and-egypt-2018/barafu-camp-day-6-93018", "africa-and-egypt-2018/baranco-camp-day-4-3900m-92818", "africa-and-egypt-2018/from-rain-forest-to-pygmy-forest-to", "africa-and-egypt-2018/hakuna-shida-kilimanjaro-summit-195k", "africa-and-egypt-2018/karanga-camp-day-5-4k-92918", "africa-and-egypt-2018/the-cathedral-shira-2-camp-day-3-92718"] },
  { id: 682, name: "Bwindi Impenetrable National Park", country: 'UG', kind: 'natural', when: '2018-10', entries: ["africa-and-egypt-2018/gorillas-in-mist-101218"] },
  { id: 89, name: "Historic Cairo", country: 'EG', kind: 'cultural', when: '2018-10', entries: ["africa-and-egypt-2018/bye-egypt-bring-on-butter-pretzels"] },
  { id: 1586, name: "Memorial sites of the Genocide: Nyamata, Murambi, Gisozi and Bisesero", country: 'RW', kind: 'cultural', when: '2018-10', entries: ["africa-and-egypt-2018/genocide-and-day-in-kigali-rwanda-101918"] },
  { id: 86, name: "Memphis and its Necropolis – the Pyramid Fields from Giza to Dahshur", country: 'EG', kind: 'cultural', when: '2018-10', entries: ["africa-and-egypt-2018/pyramids-of-giza-fantastic-impromptu"] },
  { id: 39, name: "Ngorongoro Conservation Area", country: 'TZ', kind: 'mixed', when: '2018-10', entries: ["africa-and-egypt-2018/black-rhino-in-ngorongoro-10818"] },
  { id: 156, name: "Serengeti National Park", country: 'TZ', kind: 'natural', when: '2018-10', entries: ["africa-and-egypt-2018/serengeti-day-1-lions-and-leopard-10518", "africa-and-egypt-2018/serengeti-day-2-lions-and-all-animals", "africa-and-egypt-2018/serengeti-day-3-cheetahs-10718"] },
  { id: 173, name: "Stone Town of Zanzibar", country: 'TZ', kind: 'cultural', when: '2018-10', entries: ["africa-and-egypt-2018/driving-on-wrong-side-of-road-outside"] },
  { id: 1037, name: "Swiss Alps Jungfrau-Aletsch", country: 'CH', kind: 'natural', when: '2019-08', entries: [] },
  { id: 357, name: "Göreme National Park and the Rock Sites of Cappadocia", country: 'TR', kind: 'mixed', when: '2019-12', entries: [] },
  { id: 356, name: "Historic Areas of Istanbul", country: 'TR', kind: 'cultural', when: '2019-12', entries: [] },
  { id: 1496, name: "The 20th-Century Architecture of Frank Lloyd Wright", country: 'US', kind: 'cultural', when: '2021-04', entries: [] },
  { id: 28, name: "Yellowstone National Park", country: 'US', kind: 'natural', when: '2021-05', entries: [] },
  { id: 688, name: "Historic Monuments of Ancient Kyoto (Kyoto, Uji and Otsu Cities)", country: 'JP', kind: 'cultural', when: '2022-12', entries: ["japan-2022/first-onsen-and-kyoto-122922"] },
  { id: 816, name: "Changdeokgung Palace Complex", country: 'KR', kind: 'cultural', when: '2024-09', entries: [] },
  { id: 738, name: "Jongmyo Shrine", country: 'KR', kind: 'cultural', when: '2024-09', entries: [] },
  { id: 1182, name: "Islands and Protected Areas of the Gulf of California", country: 'MX', kind: 'natural', when: '2025', entries: [] },
  { id: 723, name: "Cultural Landscape of Sintra", country: 'PT', kind: 'cultural', when: '2025-06', entries: [] },
  { id: 412, name: "Historic Centre of Mexico City and Xochimilco", country: 'MX', kind: 'cultural', when: '2025-12', entries: [] },
  { id: 415, name: "Historic Centre of Oaxaca and Archaeological Site of Monte Albán", country: 'MX', kind: 'cultural', when: '2026-01', entries: [] },
];
