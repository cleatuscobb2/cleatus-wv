/**
 * The treks whose miles are in the entries: what "miles trekked" adds up, and what
 * the numbers page says it is made of.
 *
 * Read on 2027-01-01 out of every entry tagged 'trekking'. A trek is here only if an
 * entry gives its distance; `text` is that line, word for word. Each trip's own
 * `stats.trekMiles` is the sum of its treks here (treks.test.ts checks both).
 */
export interface Trek {
  /** As it reads in "the Karakoram (85)". */
  name: string;
  miles: number;
  trip: string;
  /** Where the distance is written, and the words. Annapurna's is a sum of its days instead. */
  source?: { entry: string; text: string };
}

export const TREKS: Trek[] = [
  // Step-counter totals on eight of the 13 days, village walks included; Andy asked for them to count.
  { name: 'eight of the 13 days on the Annapurna Circuit, off a step counter', miles: 105, trip: 'nepal-tibet-india-golden-triangle-2015' },
  { name: 'the Karakoram', miles: 85, trip: 'k2pakistanseasia2024', source: { entry: 'day-11-end-of-our-karakoram-gg-la-trek', text: 'total 85 miles' } },
  { name: 'Torres del Paine', miles: 41, trip: 'patagoniaspectacular2015', source: { entry: 'such-amazing-hike-until-next-time-tdp', text: '41 miles total hike' } },
  { name: 'Fitz Roy', miles: 36, trip: 'patagoniaspectacular2015', source: { entry: 'it-at-fitz-roy-kinda-morning-1230', text: '36 miles total hike' } },
  { name: 'the Laugavegur in Iceland', miles: 30, trip: 'iceland-germany-austria-croatia-bosnia-2013', source: { entry: 'taking-it-easy-before-big-hike', text: 'the 30 mile hike' } },
  { name: 'the Inca Trail', miles: 28, trip: 'ecuador-galapagos-bolivia-peru-macchu-picchu-2011', source: { entry: 'machu-picchu-incredible-end-to-amazing', text: 'the Inca Trail was 28 miles' } },
  // 12 km. The two days after it have no distance.
  { name: 'the first day above Bariloche', miles: 7, trip: 'patagoniapt2andcolumbia2017', source: { entry: 'hiking-up-cathedral-day-1-12km-1219', text: '12 km up' } },
];

/** "a (1), b (2) and c (3)", longest first. */
export const trekList = (treks: Pick<Trek, 'name' | 'miles'>[] = TREKS): string => {
  const parts = [...treks].sort((a, b) => b.miles - a.miles).map((t) => `${t.name} (${t.miles})`);
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
};
