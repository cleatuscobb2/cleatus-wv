/**
 * The countries a trip covers, for the home guard: a position nobody chose by
 * hand has to be in one of them (./home-zones.ts).
 */
import { getStore } from './store/index.ts';
import { readTrip } from './trip-edit.ts';

/** Empty when the trip can't be read, which lets no automatic position through. */
export async function countriesOf(trip: string): Promise<string[]> {
  try {
    return readTrip((await getStore().read(`src/content/trips/${trip}.mdx`)).text).countries ?? [];
  } catch {
    return [];
  }
}
