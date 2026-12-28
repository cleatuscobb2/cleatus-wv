/**
 * Which photograph a trip shows large on the trips page. scripts/covers.ts
 * measures them and asks this once for each trip.
 */
export interface Shot {
  src: string;
  w: number;
  h: number;
  /** The day of the entry it opens, YYYY-MM-DD. */
  date: string;
}

/** A picture at least this long on one side can fill the big frame. */
const BIG_ENOUGH = 1000;

/** Wide pictures suit the frame, so a tall one has to be clearly bigger to win. */
const score = (s: { w: number; h: number }) => s.w * s.h * (s.w >= s.h ? 1 : 0.6);

/**
 * The cover, unless it is too small to enlarge: then the trip's largest
 * photograph. Before anyone has chosen a cover (a trip being written from the
 * road) it is the newest day's, looking back to the last one that fills the frame.
 */
export function stagePick(hero: Omit<Shot, 'date'> | null, shots: Shot[]): string | null {
  if (hero && Math.max(hero.w, hero.h) >= BIG_ENOUGH) return hero.src;
  if (!hero) {
    const newest = shots
      .filter((s) => s.w >= BIG_ENOUGH && s.w >= s.h)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (newest) return newest.src;
  }
  const best = [...shots].sort((a, b) => score(b) - score(a))[0];
  if (best && (!hero || score(best) > score(hero) * 1.5)) return best.src;
  return hero?.src ?? null;
}
