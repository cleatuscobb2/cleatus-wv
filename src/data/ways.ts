/**
 * How you get from one place to the next: an entry's `arrivedBy`. Each has its own line on a
 * trip's map (src/scripts/journey-map.ts) and in the key beside it (src/components/WayLine.astro).
 * One to a leg: whichever covered most of the way. A journey broken by a layover or a change is
 * several legs: the entry's `via` has the stops on the way, and `arrivedBy` is then the last leg.
 */
export const WAYS = ['plane', 'train', 'bus', 'car', 'boat', 'bike', 'foot'] as const;
export type Way = (typeof WAYS)[number];

export const WAY_LABELS: Record<Way, string> = {
  plane: 'Plane',
  train: 'Train',
  bus: 'Bus',
  car: 'Car',
  boat: 'Boat',
  bike: 'Bike',
  foot: 'On foot',
};

export const WAY_ICONS: Record<Way, string> = {
  plane: '✈️',
  train: '🚆',
  bus: '🚌',
  car: '🚗',
  boat: '⛴️',
  bike: '🛵',
  foot: '🥾',
};

/** What each one takes in, for whoever is choosing. */
export const WAY_HINTS: Partial<Record<Way, string>> = {
  bus: 'or minibus, shuttle',
  car: 'or taxi, van, jeep, tuk-tuk',
  boat: 'or ferry',
  bike: 'or motorbike, scooter',
};

export const isWay = (x: unknown): x is Way => (WAYS as readonly unknown[]).includes(x);

/** A stop on the way to where an entry is: a layover, a change of train. */
export interface Via {
  name: string;
  lat: number;
  lng: number;
  /** How they got to this stop from the one before. */
  by?: Way;
}
/** More than this in one journey and it wants an entry of its own. */
export const VIA_MAX = 6;
