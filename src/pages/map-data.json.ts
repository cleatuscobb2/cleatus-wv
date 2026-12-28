/**
 * Everything the interactive globe on /map/ draws, as one static JSON file the
 * page fetches only once the map is actually starting — so the page itself
 * stays light and still renders without JavaScript.
 *
 *  - countries: the visited ones only, at 50m resolution, rounded to ~1 km
 *  - events:    every located entry (its kinds pick the icon) plus a country-
 *               level dive marker wherever the log says they dived but no
 *               located entry does
 *  - places:    every city and place they've been — the entries' places merged
 *               (src/lib/places.ts) with the ones added in /admin/places
 *  - trips:     for the timeline and the tour — where each trip should fly to
 */
import { getCollection } from 'astro:content';
import { feature } from 'topojson-client';
import { geoContains, geoDistance } from 'd3-geo';
import { boxOf, heartOf, mendAntimeridian, slim, type Feat } from '../lib/geo-shapes.ts';
import world from 'world-atlas/countries-50m.json';
import usStates from 'us-atlas/states-10m.json';
import { NOT_YET, STATES } from '../data/us-states.ts';
import { COUNTRY_NAMES, COUNTRY_NUMERIC, POINT_MARKERS } from '../data/trip-meta.ts';
import { beenTo, yearSpans, FLAGS } from '../data/been-to.ts';
import { kindsOf, type Kind } from '../lib/journey.ts';
import { buildPlaces } from '../lib/places.ts';
import { published, mapPhoto } from '../lib/pictures.ts';
import { entrySlug, fmtDateShort, tripIdOf, chronological } from '../lib/entries.ts';

export async function GET() {
  const now = new Date();
  const trips = (await getCollection('trips')).filter((t) => t.data.dateStart <= now);
  const entries = chronological(await getCollection('entries', ({ data }) => !data.draft))
    .filter((e) => trips.some((t) => t.id === tripIdOf(e)));
  const been = beenTo(now);
  const written = new Set(trips.flatMap((t) => t.data.countries));
  const codes = [...new Set([...written, ...Object.keys(been)])];
  const tripsIn = (code: string) => trips.filter((t) => t.data.countries.includes(code));

  const located = entries.filter((e) => e.data.location?.lat != null && e.data.location?.lng != null);
  const tripShort = (id: string) => trips.find((t) => t.id === id)?.data.shortTitle ?? id;

  const events: Record<string, unknown>[] = located.map((e) => ({
    lng: e.data.location!.lng,
    lat: e.data.location!.lat,
    kinds: kindsOf(e),
    title: e.data.title,
    href: `/${tripIdOf(e)}/${entrySlug(e)}/`,
    when: fmtDateShort(e.data.date) + ` ${e.data.date.getUTCFullYear()}`,
    place: e.data.location!.name,
    trip: tripShort(tripIdOf(e)),
  }));

  // --- countries ---------------------------------------------------------------
  const all = (feature(world as never, (world as never as { objects: { countries: unknown } }).objects.countries) as unknown as {
    features: Feat[];
  }).features;
  const byNum = new Map(all.map((f) => [String(f.id), f]));
  const alphaOf = new Map(Object.entries(COUNTRY_NUMERIC).map(([a, n]) => [n, a]));
  const countries: Feat[] = [];
  const hearts: Record<string, [number, number]> = {};
  const boxes: Record<string, [number, number, number, number]> = {};

  for (const code of codes) {
    const f = byNum.get(COUNTRY_NUMERIC[code] ?? '');
    const kinds: Partial<Record<Kind, number>> = {};
    if (f) {
      for (const e of located) {
        if (!geoContains(f as never, [e.data.location!.lng!, e.data.location!.lat!])) continue;
        for (const k of kindsOf(e)) kinds[k] = (kinds[k] ?? 0) + 1;
      }
    }
    const props = {
      code,
      name: COUNTRY_NAMES[code] ?? code,
      state: written.has(code) ? 'written' : 'been',
      years: been[code]?.length ? yearSpans(been[code]) : tripsIn(code).length ? '' : 'date not recorded',
      trips: tripsIn(code).map((t) => ({ id: t.id, title: t.data.shortTitle, year: t.data.year })),
      kinds,
    };
    if (f) {
      hearts[code] = heartOf(f.geometry);
      boxes[code] = boxOf(f.geometry);
      const geometry = mendAntimeridian({ type: f.geometry.type, coordinates: slim(f.geometry.coordinates) });
      countries.push({ type: 'Feature', geometry, properties: { ...props, heart: hearts[code], box: boxes[code] } });
    } else if (POINT_MARKERS[code]) {
      // Too small for the dataset: a point the globe draws as a dot.
      const [x, y] = POINT_MARKERS[code];
      hearts[code] = [x, y];
      boxes[code] = [x - 0.6, y - 0.6, x + 0.6, y + 0.6];
      countries.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [x, y] }, properties: { ...props, heart: hearts[code], box: boxes[code] } });
    }
  }

  // --- places: cities and towns, from the entries and from /admin/places ------------
  const hand = (await getCollection('places')).map((p) => ({ id: p.id, ...p.data }));
  const visited = new Set(codes);
  /*
   * The country a place is in. The outline that holds it, if that's somewhere
   * they've been; otherwise — just off an outline (Venice, Hvar, a Galápagos
   * landing), or an island the outlines give a neighbour (San Andrés is
   * Colombian) — the nearest of `prefer` (the entry's trip countries), or of
   * everywhere they've been.
   */
  const countryOf = (lng: number, lat: number, prefer: string[] = []) => {
    const f = all.find((x) => geoContains(x as never, [lng, lat]));
    const a = f ? alphaOf.get(String(f.id)) : undefined;
    if (a && (prefer.includes(a) || visited.has(a))) return a;
    const pool = prefer.some((c) => hearts[c]) ? new Set(prefer) : visited;
    let best = '';
    let bestD = Infinity;
    for (const [c, h] of Object.entries(hearts)) {
      if (!pool.has(c)) continue;
      const d = geoDistance([lng, lat], h) * 6371;
      if (d < bestD) { bestD = d; best = c; }
    }
    // A home-country stopover (Brooklyn, Houston) stays where it is.
    return a && bestD > 2000 ? a : best || a || '';
  };
  const places = buildPlaces(
    located.map((e) => ({
      name: e.data.location!.name,
      lat: e.data.location!.lat!,
      lng: e.data.location!.lng!,
      title: e.data.title,
      href: `/${tripIdOf(e)}/${entrySlug(e)}/`,
      date: e.data.date.toISOString().slice(0, 10),
      trip: tripShort(tripIdOf(e)),
      country: countryOf(e.data.location!.lng!, e.data.location!.lat!, trips.find((t) => t.id === tripIdOf(e))?.data.countries),
    })),
    hand,
    countryOf,
  ).map((p) => ({ ...p, countryName: COUNTRY_NAMES[p.country] ?? p.country }));

  // The same rule for an entry: its trip's countries first (San Andrés dives are Colombian).
  const countryOfEntry = (e: (typeof located)[number]) =>
    countryOf(e.data.location!.lng!, e.data.location!.lat!, trips.find((t) => t.id === tripIdOf(e))?.data.countries);

  // Dive sites added in /admin/places ("Dived here"): a dive marker on each.
  const handDives = hand.filter((p) => p.dived);
  for (const p of handDives) {
    events.push({
      lng: p.lng,
      lat: p.lat,
      kinds: ['diving'],
      title: `Dived at ${p.name}`,
      href: tripsIn(p.country).length ? `/places/${p.country.toLowerCase()}/` : null,
      when: p.when ? yearSpans([p.when]) : '',
      place: COUNTRY_NAMES[p.country] ?? p.country,
      trip: '',
    });
  }

  // Dived there, per the log, but neither an entry nor a hand-added place says
  // where: one marker in the middle of the country.
  for (const code of FLAGS.scuba as readonly string[]) {
    if (!codes.includes(code) || !hearts[code]) continue;
    const covered = handDives.some((p) => p.country === code) || located.some(
      (e) => e.data.tags.includes('diving') && countryOfEntry(e) === code,
    );
    if (covered) continue;
    const ts = tripsIn(code);
    events.push({
      lng: hearts[code][0],
      lat: hearts[code][1],
      kinds: ['diving'],
      title: `Dived in ${COUNTRY_NAMES[code] ?? code}`,
      href: ts.length ? `/places/${code.toLowerCase()}/` : null,
      when: been[code]?.length ? yearSpans(been[code]) : '',
      place: COUNTRY_NAMES[code] ?? code,
      trip: '',
    });
  }

  // --- trips: where the tour and the timeline fly to ----------------------------------
  const tripOut = trips
    .sort((a, b) => +a.data.dateStart - +b.data.dateStart)
    .map((t) => {
      // Stops in a country the trip doesn't list — a Brooklyn stopover, a Houston
      // layover on the way out — would stretch the view across an ocean. Points
      // just off the outlines (Venice, Hvar, the Galápagos) are in no country and stay.
      const elsewhere = (lng: number, lat: number) =>
        all.some((f) => {
          const a = alphaOf.get(String(f.id));
          return a && !t.data.countries.includes(a) && geoContains(f as never, [lng, lat]);
        });
      const pts = located
        .filter((e) => tripIdOf(e) === t.id && !elsewhere(e.data.location!.lng!, e.data.location!.lat!))
        .map((e) => [e.data.location!.lng!, e.data.location!.lat!] as const);
      const ccBoxes = t.data.countries.map((c) => boxes[c]).filter(Boolean);
      const src = pts.length >= 2
        ? pts.map(([x, y]) => [x, y, x, y] as const)
        : ccBoxes;
      const box = src.length
        ? [Math.min(...src.map((b) => b[0])), Math.min(...src.map((b) => b[1])), Math.max(...src.map((b) => b[2])), Math.max(...src.map((b) => b[3]))]
        : null;
      return {
        id: t.id,
        title: t.data.title,
        shortTitle: t.data.shortTitle,
        year: t.data.year,
        countries: t.data.countries,
        box,
        route: pts,
      };
    });

  // --- Instagram posts: only the pinned ones go on the map ----------------------------
  const instagramPhotos = (await getCollection('instagram'))
    .filter((p) => p.data.lat != null && p.data.lng != null)
    .sort((a, b) => a.data.date.localeCompare(b.data.date))
    .map((p) => {
      const d = new Date(`${p.data.date}T00:00:00Z`);
      const trip = trips.find((t) => t.id === p.data.trip);
      const entryTitle = p.data.entry
        ? located.find((e) => tripIdOf(e) === p.data.trip && entrySlug(e) === p.data.entry)?.data.title
        : undefined;
      return {
        day: p.data.date,
        lat: p.data.lat, lng: p.data.lng, author: p.data.author, caption: p.data.caption,
        when: p.data.dateLabel ?? `${fmtDateShort(d)} ${d.getUTCFullYear()}`,
        place: [p.data.place, p.data.country ? COUNTRY_NAMES[p.data.country] ?? '' : ''].filter(Boolean).join(', '),
        // Links to its entry if it has one, otherwise to its trip.
        link: entryTitle
          ? { href: `/${p.data.trip}/${p.data.entry}/`, title: entryTitle }
          : trip ? { href: `/${trip.id}/`, title: trip.data.shortTitle } : null,
        media: p.data.media.map(({ src, thumb, poster, clip, video }) => ({ src, thumb, poster, clip, video })),
        ...(p.data.icon ? { icon: p.data.icon } : {}),
        ...(p.data.onGlobe ? { pin: true } : {}),
      };
    });
  // Pictures with a place join the same layer, then the whole list is put in date order again.
  const picturePhotos = published(await getCollection('pictures')).flatMap((p) => {
    const m = mapPhoto(p, tripShort);
    return m ? [{ day: p.data.date.toISOString().slice(0, 10), ...m }] : [];
  });
  const photos = [...instagramPhotos, ...picturePhotos]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map(({ day: _day, ...rest }) => rest);

  // --- US states they've been to (home isn't among the countries) --------------------
  const states = (feature(usStates as never, (usStates as never as { objects: { states: unknown } }).objects.states) as unknown as {
    features: Feat[];
  }).features
    .filter((f) => STATES[String(f.id)] && !NOT_YET.includes(STATES[String(f.id)][0]))
    .map((f) => {
      const [code, name] = STATES[String(f.id)];
      const geometry = mendAntimeridian({ type: f.geometry.type, coordinates: slim(f.geometry.coordinates) });
      return { type: 'Feature', geometry, properties: { code, name } };
    });

  // --- the next trip: not started, so nothing above counts it yet ----------------------
  // Its countries are drawn as an outline and a label points at the first of them.
  const soon = (await getCollection('trips'))
    .filter((t) => t.data.dateStart > now)
    .sort((a, b) => +a.data.dateStart - +b.data.dateStart)[0];
  let next: Record<string, unknown> | null = null;
  if (soon) {
    const shapes: Feat[] = [];
    const nextBoxes: [number, number, number, number][] = [];
    let at: [number, number] | null = null;
    for (const code of soon.data.countries) {
      const f = byNum.get(COUNTRY_NUMERIC[code] ?? '');
      const name = COUNTRY_NAMES[code] ?? code;
      if (f) {
        at ??= heartOf(f.geometry);
        nextBoxes.push(boxOf(f.geometry));
        const geometry = mendAntimeridian({ type: f.geometry.type, coordinates: slim(f.geometry.coordinates) });
        shapes.push({ type: 'Feature', geometry, properties: { code, name } });
      } else if (POINT_MARKERS[code]) {
        const [x, y] = POINT_MARKERS[code];
        at ??= [x, y];
        nextBoxes.push([x - 0.6, y - 0.6, x + 0.6, y + 0.6]);
        shapes.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [x, y] }, properties: { code, name } });
      }
    }
    // Hong Kong is in the 50m outlines, but small enough that a ring is what finds it.
    for (const code of soon.data.countries) {
      if (!POINT_MARKERS[code] || shapes.some((s) => s.properties.code === code && s.geometry.type === 'Point')) continue;
      const [x, y] = POINT_MARKERS[code];
      shapes.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [x, y] }, properties: { code, name: COUNTRY_NAMES[code] ?? code } });
    }
    next = {
      id: soon.id,
      title: soon.data.title,
      first: COUNTRY_NAMES[soon.data.countries[0]] ?? soon.data.countries[0],
      start: +soon.data.dateStart,
      end: +soon.data.dateEnd,
      at,
      box: nextBoxes.length
        ? [Math.min(...nextBoxes.map((b) => b[0])), Math.min(...nextBoxes.map((b) => b[1])), Math.max(...nextBoxes.map((b) => b[2])), Math.max(...nextBoxes.map((b) => b[3]))]
        : null,
      shapes: { type: 'FeatureCollection', features: shapes },
    };
  }

  return new Response(JSON.stringify({
    countries: { type: 'FeatureCollection', features: countries },
    states: { type: 'FeatureCollection', features: states },
    events, places, photos, trips: tripOut, next,
  }), {
    headers: { 'Content-Type': 'application/json' },
  });
}
