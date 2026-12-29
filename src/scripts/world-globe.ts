/**
 * /map/ — the interactive globe. Enhancement only: the page already shows the
 * static SVG map and the timeline; this swaps the SVG for a spinning globe with
 * the visited countries named, a marker on every city and place they've been,
 * an icon wherever something happened, a legend that filters them, a country
 * panel, a guided tour, and timeline hovers that fly the globe to the trip.
 */
import type { Map as MLMap, GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import { openLightbox, plainClick } from './lightbox.ts';
import { arc, startCameos } from './globe-cameos.ts';
import { leanToward, spinLatitude, turnStep } from './globe-tilt.ts';
import { addDiveFlag, addEmojiIcons, addHolidayIcons, addRelief, tintWater, BASE_STYLE, esc, firstSymbolLayer, graticule, HOLIDAYS, holidayBadge, loadMaplibre, reducedMotion, webglOk } from './map-kit.ts';

interface Country {
  code: string; name: string; state: 'written' | 'been'; years: string;
  trips: { id: string; title: string; year: number }[];
  kinds: Record<string, number>; heart: [number, number]; box: [number, number, number, number];
}
interface Ev { lng: number; lat: number; kinds: string[]; title: string; href: string | null; when: string; place: string; trip: string }
interface TripOut { id: string; title: string; shortTitle: string; year: number; countries: string[]; box: number[] | null; route: [number, number][] }
interface Place {
  name: string; country: string; countryName: string; lat: number; lng: number; n: number; years: string;
  entries: { title: string; href: string; date: string; trip: string }[]; note?: string;
}
interface Photo {
  lat: number; lng: number; author: string; caption: string; when: string; place: string;
  link: { href: string; title: string } | null;
  /** For a video, `src` is the full file: heavy, so it is only ever fetched when asked for. The card plays `clip`. */
  media: { src: string; thumb?: string; poster?: string; clip?: string; video?: boolean; silent?: boolean }[];
  /** Marks a moment worth flagging in place of the camera. */
  icon?: string;
  /** Chosen in the admin to pop up by itself as the globe turns. */
  pin?: boolean;
}
/** The next trip, before it starts: outlined in gold, with a label and a countdown. */
interface NextTrip {
  id: string; title: string; first: string; start: number; end: number;
  at: [number, number] | null; box: number[] | null; shapes: GeoJSON.FeatureCollection;
}
interface Data { countries: GeoJSON.FeatureCollection; states: GeoJSON.FeatureCollection; events: Ev[]; places: Place[]; photos: Photo[]; trips: TripOut[]; next: NextTrip | null }

/** Whole days until a trip's first day, counted to midnight where the reader is. */
const daysTo = (start: number) => {
  const d = new Date(start);
  return Math.ceil((+new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.now()) / 86_400_000);
};
const inDays = (n: number) => (n > 1 ? `in ${n} days` : n === 1 ? 'tomorrow' : 'on the road');
/** Several facts for a .readout line: one escaped span each, the empty ones dropped. The rules between are CSS. */
const facts = (list: (string | null | undefined)[]) =>
  list.filter((x): x is string => Boolean(x)).map((x) => `<span>${esc(x)}</span>`).join('');

/*
 * Home view: Europe, Africa and Asia facing you, the globe filling ~94% of the
 * stage's shorter side. MapLibre draws the globe with radius
 * 512·2^zoom / (2π·cos lat) px and the camera's perspective shows less than
 * that (LIMB, about 0.75 on a landscape screen), which gives a first guess;
 * settleHome() then measures the globe actually drawn and corrects, because
 * the perspective differs on a tall phone screen.
 */
const HOME: [number, number] = [45, 28];
const FILL = 0.94;
const LIMB = 0.75;
/** The globe's drawn diameter in px: walk out from the centre until a point no longer round-trips. */
function drawnDiameter(map: MLMap, el: HTMLElement) {
  const cx = el.clientWidth / 2;
  const cy = el.clientHeight / 2;
  let x = cx;
  while (x < cx + el.clientWidth) {
    const back = map.project(map.unproject([x, cy]));
    if (Math.abs(back.x - x) > 1.5) break;
    x += 1;
  }
  return 2 * (x - cx);
}

/** Correct the first-guess zoom against the measured globe; returns the home zoom. */
function settleHome(map: MLMap, el: HTMLElement) {
  const want = Math.min(el.clientHeight, el.clientWidth) * FILL;
  for (let i = 0; i < 3; i++) {
    const got = drawnDiameter(map, el);
    if (!got || Math.abs(got - want) < 4) break;
    map.jumpTo({ zoom: map.getZoom() + Math.log2(want / got) });
  }
  return map.getZoom();
}

const homeZoom = (el: HTMLElement) => {
  const d = Math.min(el.clientHeight, el.clientWidth) * FILL;
  return Math.log2((d / LIMB) * Math.PI * Math.cos((HOME[1] * Math.PI) / 180) / 512);
};

const stage = document.querySelector<HTMLElement>('[data-globe]');
if (stage && webglOk()) start(stage).catch((err) => {
  console.warn('globe unavailable, keeping the static map', err);
  stage.removeAttribute('data-live');
  // Put the flat map back: the page hid it before the globe had loaded.
  document.documentElement.removeAttribute('data-globe-soon');
  document.querySelector('[data-map-wrap]')?.removeAttribute('data-globe-live');
});

async function start(stage: HTMLElement) {
  const el = stage.querySelector<HTMLElement>('[data-globe-map]')!;
  const cfg = JSON.parse(stage.querySelector('#globe-config')!.textContent!) as {
    icons: Record<string, string>; labels: Record<string, string>; order: string[]; defaultOff: string[];
  };
  const [ml, data] = await Promise.all([
    loadMaplibre(),
    fetch('/map-data.json').then((r) => r.json() as Promise<Data>),
  ]);

  stage.setAttribute('data-live', '');
  const map: MLMap = new ml.Map({
    container: el,
    style: BASE_STYLE,
    center: HOME,
    zoom: homeZoom(el),
    attributionControl: { compact: true },
    maxPitch: 70,
  });
  map.addControl(new ml.NavigationControl({ visualizePitch: true }), 'top-right');
  map.addControl(new ml.FullscreenControl({ container: stage }), 'top-right');
  document.querySelector('[data-map-wrap]')?.setAttribute('data-globe-live', '');

  let homeZ = homeZoom(el);
  if (import.meta.env.DEV) (window as unknown as { __globe: MLMap }).__globe = map;
  await new Promise<void>((ok) => map.once('load', () => ok()));
  map.setProjection({ type: 'globe' });
  homeZ = settleHome(map, el);
  tintWater(map);
  addRelief(map);
  const below = firstSymbolLayer(map);
  const byCode = new Map(data.countries.features.map((f) => [f.properties!.code as string, f.properties as unknown as Country]));

  // --- latitude and longitude, every 15°: on unless the switch is off ----------------------
  // The layers start hidden and the switch shows them, so a box left off stays off across a reload.
  // Drawn first, so the country shading and everything else sit over the lines.
  map.addSource('grid', { type: 'geojson', data: graticule(15) });
  const GRID = '#9fb3c4';
  map.addLayer({
    id: 'gr-line', type: 'line', source: 'grid', filter: ['==', ['geometry-type'], 'LineString'],
    layout: { visibility: 'none' },
    paint: {
      'line-color': GRID,
      'line-opacity': ['case', ['get', 'eq'], 0.45, 0.2] as never,
      'line-width': ['case', ['get', 'eq'], 1.1, 0.6] as never,
    },
  }, below);
  map.addLayer({
    id: 'gr-label', type: 'symbol', source: 'grid', filter: ['==', ['geometry-type'], 'Point'],
    layout: {
      visibility: 'none',
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 10,
      'text-letter-spacing': 0.06,
      // A parallel's name sits on its line; a meridian's just right of it, above the equator.
      'text-anchor': ['match', ['get', 'kind'], 'lng', 'bottom-left', 'bottom'] as never,
      'text-offset': ['match', ['get', 'kind'], 'lng', ['literal', [0.3, -0.25]], ['literal', [0, -0.25]]] as never,
    },
    // Brighter than the lines, so the degrees read at a glance.
    paint: { 'text-color': '#dbe6ef', 'text-opacity': 0.95, 'text-halo-color': '#0a0e13', 'text-halo-width': 1.2 },
  }, below);

  // --- countries -----------------------------------------------------------------
  map.addSource('cc', { type: 'geojson', data: data.countries, promoteId: 'code' });
  const fill = ['match', ['get', 'state'], 'written', '#7fd8e8', '#3a8f9c'];
  map.addLayer({
    id: 'cc-fill', type: 'fill', source: 'cc', filter: ['==', ['geometry-type'], 'Polygon'],
    paint: {
      'fill-color': ['case', ['boolean', ['feature-state', 'lit'], false], '#ffc24b', fill] as never,
      'fill-opacity': ['case', ['boolean', ['feature-state', 'lit'], false], 0.75, ['boolean', ['feature-state', 'hover'], false], 0.7, 0.45] as never,
    },
  }, below);
  map.addLayer({
    id: 'cc-line', type: 'line', source: 'cc', filter: ['==', ['geometry-type'], 'Polygon'],
    paint: { 'line-color': fill as never, 'line-width': 0.8, 'line-opacity': 0.9 },
  }, below);
  map.addLayer({
    id: 'cc-dot', type: 'circle', source: 'cc', filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-radius': 5,
      'circle-color': ['case', ['boolean', ['feature-state', 'lit'], false], '#ffc24b', fill] as never,
      'circle-stroke-color': '#0a0e13', 'circle-stroke-width': 1,
    },
  }, below);

  // --- the next trip: a gold outline that breathes, and a label beside it ------------------
  const next = data.next;
  if (next) {
    map.addSource('nx', { type: 'geojson', data: next.shapes });
    map.addLayer({
      id: 'nx-fill', type: 'fill', source: 'nx', filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': '#ffc24b', 'fill-opacity': 0.08 },
    }, below);
    map.addLayer({
      id: 'nx-line', type: 'line', source: 'nx', filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'line-color': '#ffc24b', 'line-width': 1.6, 'line-dasharray': [2, 1.5], 'line-opacity': 0.9 },
    }, below);
    map.addLayer({
      id: 'nx-ring', type: 'circle', source: 'nx', filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': 7, 'circle-color': 'rgba(255, 194, 75, 0.12)', 'circle-stroke-color': '#ffc24b', 'circle-stroke-width': 1.6 },
    }, below);
    if (!reducedMotion()) {
      const t0 = performance.now();
      let last = 0;
      const breathe = (t: number) => {
        // A slow swell, about every four seconds; the map only redraws a few times a second for it.
        if (t - last > 120 && !document.hidden) {
          last = t;
          const k = 0.5 + 0.5 * Math.sin(((t - t0) / 4000) * Math.PI * 2);
          map.setPaintProperty('nx-line', 'line-opacity', 0.45 + 0.5 * k);
          map.setPaintProperty('nx-fill', 'fill-opacity', 0.04 + 0.1 * k);
        }
        requestAnimationFrame(breathe);
      };
      requestAnimationFrame(breathe);
    }
  }

  // --- US states they've been to: home isn't among the countries, so it's by state ------
  map.addSource('st', { type: 'geojson', data: data.states, promoteId: 'code' });
  map.addLayer({
    id: 'st-fill', type: 'fill', source: 'st',
    paint: {
      'fill-color': '#3a8f9c',
      'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.7, 0.45] as never,
    },
  }, below);
  map.addLayer({
    id: 'st-line', type: 'line', source: 'st',
    paint: { 'line-color': '#7fd8e8', 'line-width': 0.6, 'line-opacity': 0.55 },
  }, below);
  stage.querySelector('[data-states-n]')!.textContent = `${data.states.features.length} of 50`;

  // --- trip routes, faint, so the events read as journeys ------------------------------
  map.addSource('routes', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: data.trips.filter((t) => t.route.length > 1).map((t) => ({
        type: 'Feature', properties: { id: t.id }, geometry: { type: 'LineString', coordinates: t.route },
      })),
    },
    promoteId: 'id',
  });
  map.addLayer({
    id: 'routes', type: 'line', source: 'routes',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['case', ['boolean', ['feature-state', 'lit'], false], '#ffc24b', '#7fd8e8'] as never,
      'line-opacity': ['case', ['boolean', ['feature-state', 'lit'], false], 0.95, 0.28] as never,
      'line-width': ['case', ['boolean', ['feature-state', 'lit'], false], 2.5, 1.2] as never,
    },
  });

  // --- country names: the visited ones, in the site's teal, over the basemap's grey ---------
  for (const id of ['place_country_major', 'place_country_minor', 'place_country_other']) {
    if (map.getLayer(id)) map.setPaintProperty(id, 'text-opacity', 0.45);
  }
  map.addSource('cc-names', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: data.countries.features.map((f) => ({
        type: 'Feature' as const,
        properties: { code: f.properties!.code, name: f.properties!.name, state: f.properties!.state },
        geometry: { type: 'Point' as const, coordinates: f.properties!.heart as [number, number] },
      })),
    },
  });
  map.addLayer({
    id: 'cc-name', type: 'symbol', source: 'cc-names', maxzoom: 5.2,
    layout: {
      'text-field': ['upcase', ['get', 'name']],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 1, 9, 4, 13],
      'text-letter-spacing': 0.12,
      'text-max-width': 7,
      'symbol-sort-key': ['match', ['get', 'state'], 'written', 0, 1],
    },
    paint: {
      'text-color': ['match', ['get', 'state'], 'written', '#a9e9f2', '#7fc4cc'],
      'text-halo-color': '#081626', 'text-halo-width': 1.4,
      'text-opacity': ['interpolate', ['linear'], ['zoom'], 4.4, 1, 5.2, 0],
    },
  });

  // --- cities and places: a dot for each, named once you're close enough to read them ----------
  // White dots have entries written from them; yellow ones are places they've been and haven't written from.
  const writtenFrom = data.places.filter((p) => p.n > 0).length;
  const setN = (sel: string, n: number) => { const el = stage.querySelector(sel); if (el) el.textContent = String(n); };
  setN('[data-places-written-n]', writtenFrom);
  setN('[data-places-been-n]', data.places.length - writtenFrom);
  map.addSource('places', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: data.places.map((p, i) => ({
        type: 'Feature' as const, id: i,
        properties: { i, name: p.name, n: p.n },
        geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
      })),
    },
  });
  map.addLayer({
    id: 'pl-dot', type: 'circle', source: 'places',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, ['case', ['>=', ['get', 'n'], 3], 2.6, 1.8], 6, ['case', ['>=', ['get', 'n'], 3], 5, 4]] as never,
      // White where they've written from; yellow where they've been but haven't yet.
      'circle-color': ['case', ['>', ['get', 'n'], 0], '#f4fbfc', '#ffc24b'] as never,
      'circle-stroke-color': '#0a0e13',
      'circle-stroke-width': 1,
    },
  });
  map.addLayer({
    id: 'pl-label', type: 'symbol', source: 'places', minzoom: 2.2,
    layout: {
      // The places with the most entries are named first; the rest join in closer up.
      'text-field': ['step', ['zoom'], ['case', ['>=', ['get', 'n'], 4], ['get', 'name'], ''], 3.4, ['get', 'name']] as never,
      'text-font': ['case', ['>=', ['get', 'n'], 3], ['literal', ['Noto Sans Bold']], ['literal', ['Noto Sans Regular']]] as never,
      'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 7, 13],
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
      // Far enough out to clear an event icon or cluster badge on the same spot.
      'text-radial-offset': 1.35,
      'text-justify': 'auto',
      'text-max-width': 9,
      'symbol-sort-key': ['-', 0, ['get', 'n']] as never,
    },
    paint: { 'text-color': '#eef7f8', 'text-halo-color': '#081626', 'text-halo-width': 1.5 },
  });

  // --- Instagram posts, under the events so a photo never hides a story -------------------
  // A post can flag a moment with its own emoji (🤥 for the whales off Nordreisa).
  const igIcons = [...new Set(data.photos.map((p) => p.icon).filter((x): x is string => Boolean(x)))];
  addEmojiIcons(map, { 'ig-photo': '📷', 'ig-video': '🎥', ...Object.fromEntries(igIcons.map((e, n) => [`ig-m${n}`, e])) }, '#ff8fb8');
  const igFeature = (p: Photo, i: number) => ({
    type: 'Feature' as const,
    properties: { i, icon: p.icon ? `ig-m${igIcons.indexOf(p.icon)}` : p.media.some((m) => m.video) ? 'ig-video' : 'ig-photo' },
    geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
  });
  map.addSource('ig', {
    type: 'geojson', cluster: true, clusterRadius: 30, clusterMaxZoom: 11,
    data: { type: 'FeatureCollection', features: data.photos.flatMap((p, i) => (p.icon ? [] : [igFeature(p, i)])) },
  });
  // Flagged moments stay out of the clusters, so their emoji shows at every zoom.
  map.addSource('igm', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: data.photos.flatMap((p, i) => (p.icon ? [igFeature(p, i)] : [])) },
  });
  map.addLayer({
    id: 'ig-cluster', type: 'circle', source: 'ig', filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#12161c', 'circle-stroke-color': '#ff8fb8', 'circle-stroke-width': 2,
      'circle-radius': ['step', ['get', 'point_count'], 12, 8, 15, 25, 18],
    },
  });
  map.addLayer({
    id: 'ig-count', type: 'symbol', source: 'ig', filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true },
    paint: { 'text-color': '#ff8fb8' },
  });
  map.addLayer({
    id: 'ig-icon', type: 'symbol', source: 'ig', filter: ['!', ['has', 'point_count']],
    layout: { 'icon-image': ['get', 'icon'], 'icon-size': 0.5, 'icon-allow-overlap': true },
  });
  // Drawn larger than a plain photo, and above the photo clusters.
  map.addLayer({
    id: 'ig-moment', type: 'symbol', source: 'igm',
    layout: { 'icon-image': ['get', 'icon'], 'icon-size': 0.85, 'icon-allow-overlap': true },
  });
  const igRow = stage.querySelector<HTMLElement>('[data-ig-row]');
  if (igRow) igRow.hidden = !data.photos.length;
  stage.querySelector('[data-ig-n]')!.textContent = String(data.photos.length);

  // --- events ----------------------------------------------------------------------------
  // Every dive site flies the dive flag: as its marker, or pinned to the corner of one.
  addDiveFlag(map, 'k-diving');
  // Christmas and New Year's in gold, and a badge on any cluster that holds one.
  addHolidayIcons(map, cfg.icons);
  addEmojiIcons(map, Object.fromEntries(Object.entries(cfg.icons).map(([k, v]) => [`k-${k}`, v])));
  const enabled = new Set(cfg.order.filter((k) => !cfg.defaultOff.includes(k)));
  const evFeatures = () => ({
    type: 'FeatureCollection' as const,
    features: data.events.flatMap((e, i) => {
      const k = cfg.order.find((x) => e.kinds.includes(x) && enabled.has(x));
      const dive = e.kinds.includes('diving') && enabled.has('diving');
      const has = (h: string) => (e.kinds.includes(h) && enabled.has(h) ? 1 : 0);
      return k ? [{ type: 'Feature' as const, id: i, properties: { i, kind: k, dv: dive ? 1 : 0, xm: has('christmas'), ny: has('new-year') }, geometry: { type: 'Point' as const, coordinates: [e.lng, e.lat] } }] : [];
    }),
  });
  map.addSource('ev', {
    type: 'geojson', data: evFeatures(), cluster: true, clusterRadius: 38, clusterMaxZoom: 9,
    // How many dives a cluster holds, so a cluster with dives in it shows the flag too.
    clusterProperties: { dv: ['+', ['get', 'dv']], xm: ['+', ['get', 'xm']], ny: ['+', ['get', 'ny']] },
  });
  map.addLayer({
    id: 'ev-cluster', type: 'circle', source: 'ev', filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#12161c', 'circle-stroke-color': '#ffc24b', 'circle-stroke-width': 2,
      'circle-radius': ['step', ['get', 'point_count'], 13, 8, 16, 25, 20],
    },
  });
  map.addLayer({
    id: 'ev-count', type: 'symbol', source: 'ev', filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true },
    paint: { 'text-color': '#ffc24b' },
  });
  map.addLayer({
    id: 'ev-icon', type: 'symbol', source: 'ev', filter: ['!', ['has', 'point_count']],
    layout: { 'icon-image': ['concat', 'k-', ['get', 'kind']], 'icon-size': 1, 'icon-allow-overlap': true },
  });
  // The small flag on a dive site whose marker shows something else, and on clusters holding dives.
  map.addLayer({
    id: 'ev-dive', type: 'symbol', source: 'ev',
    filter: ['any',
      ['all', ['has', 'point_count'], ['>', ['get', 'dv'], 0]],
      ['all', ['!', ['has', 'point_count']], ['==', ['get', 'dv'], 1], ['!=', ['get', 'kind'], 'diving']],
    ] as never,
    layout: {
      'icon-image': 'k-diving-badge', 'icon-size': 1, 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'icon-offset': ['case', ['has', 'point_count'], ['literal', [16, -16]], ['literal', [13, -13]]] as never,
    },
  });
  // The holiday badge, top left where the dive flag is top right: on a cluster holding a
  // Christmas or New Year's, and on a holiday whose marker shows something else (Beth cried).
  map.addLayer({
    id: 'ev-holiday', type: 'symbol', source: 'ev',
    filter: ['any',
      ['all', ['has', 'point_count'], ['>', ['+', ['get', 'xm'], ['get', 'ny']], 0]],
      ['all', ['!', ['has', 'point_count']], ['>', ['+', ['get', 'xm'], ['get', 'ny']], 0],
        ['!', ['in', ['get', 'kind'], ['literal', HOLIDAYS]]]],
    ] as never,
    layout: {
      'icon-image': holidayBadge as never, 'icon-size': 1, 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      // Anchored by its right edge, so the wider two-holiday badge grows away from the marker.
      'icon-anchor': 'right',
      'icon-offset': ['case', ['has', 'point_count'], ['literal', [-6, -16]], ['literal', [-4, -13]]] as never,
    },
  });
  // Place names over the icons, so a badge never hides the name beside it.
  map.moveLayer('pl-label');

  // --- interaction -------------------------------------------------------------------------
  const panel = stage.querySelector<HTMLElement>('[data-globe-panel]')!;
  const caption = stage.querySelector<HTMLElement>('[data-globe-caption]')!;
  const popup = new ml.Popup({ closeButton: false, maxWidth: '280px', offset: 18, className: 'globe-pop' });

  let spinning = !reducedMotion();
  /** Someone has turned it, or is turning it now. The photo teasers stay with it, until something is pressed. */
  let byHand = false;
  let touring = 0;
  let clearCameos = () => {};
  /** Something on the map has been pressed, or it is flying somewhere: it stops, and the teasers clear the way. */
  const stopSpin = () => { spinning = false; byHand = false; clearCameos(); };
  // As it turns it leans north or south toward the densest photos and entries coming up.
  const latFor = spinLatitude([
    ...data.photos.map((p) => ({ lat: p.lat, lng: p.lng, w: p.media.length })),
    ...data.events.map((e) => ({ lat: e.lat, lng: e.lng, w: 1 })),
  ]);
  const spin = () => {
    if (!spinning || map.isMoving() || map.getZoom() > homeZ + 0.3) return;
    const c = map.getCenter();
    // It turns more slowly while it has a long way to lean, so the dip or climb reads as one movement.
    const lng = c.lng + turnStep(c.lat, latFor(c.lng + 4));
    map.easeTo({ center: [lng, leanToward(c.lat, latFor(lng))], duration: 1000, easing: (t) => t });
  };
  map.on('moveend', spin);
  // Taken hold of, it stops turning by itself and the teasers that are up stay up.
  for (const ev of ['mousedown', 'touchstart', 'wheel'] as const) map.on(ev, () => { if (spinning) { spinning = false; byHand = true; } });
  for (const ev of ['dragstart', 'rotatestart'] as const) {
    map.on(ev, (e) => {
      // A flight turns the globe too, and nobody's hand is in that.
      if (!(e as { originalEvent?: Event }).originalEvent || touring) return;
      spinning = false;
      byHand = !reducedMotion();
    });
  }
  // A press on the open sea puts them away; so does a press on anything else.
  map.on('click', stopSpin);
  // Hold the home view a moment — Europe, Africa and Asia — before it starts to turn.
  setTimeout(spin, 4000);

  let hovered: string | null = null;
  map.on('mousemove', 'cc-fill', (e) => {
    const id = e.features?.[0]?.properties?.code as string | undefined;
    if (hovered && hovered !== id) map.setFeatureState({ source: 'cc', id: hovered }, { hover: false });
    if (id) { hovered = id; map.setFeatureState({ source: 'cc', id }, { hover: true }); }
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', 'cc-fill', () => {
    if (hovered) map.setFeatureState({ source: 'cc', id: hovered }, { hover: false });
    hovered = null;
    map.getCanvas().style.cursor = '';
  });

  const showCountry = (code: string) => {
    const c = byCode.get(code);
    if (!c) return;
    const kinds = typeof c.kinds === 'string' ? JSON.parse(c.kinds) : c.kinds;
    const trips = typeof c.trips === 'string' ? JSON.parse(c.trips) : c.trips;
    const k = cfg.order.filter((x) => kinds[x]);
    panel.innerHTML = `
      <button class="gp__close" type="button" aria-label="Close">×</button>
      <p class="ui gp__kicker">${c.state === 'written' ? 'Written up' : 'Been, no entries yet'}</p>
      <h2 class="gp__name">${esc(c.name)}</h2>
      ${c.years ? `<p class="gp__years">${esc(c.years)}</p>` : ''}
      ${k.length ? `<ul class="gp__kinds">${k.map((x) => `<li><span aria-hidden="true">${cfg.icons[x]}</span> ${esc(cfg.labels[x])} <b>${kinds[x]}</b></li>`).join('')}</ul>` : ''}
      ${trips.length ? `<ul class="gp__trips">${trips.map((t: TripOut) => `<li><a href="/${t.id}/">${esc(t.title)}</a> <span>${t.year}</span></li>`).join('')}</ul>
        <a class="gp__more" href="/places/${code.toLowerCase()}/">Read every entry from ${esc(c.name)}</a>` : ''}`;
    panel.hidden = false;
    panel.querySelector('.gp__close')!.addEventListener('click', () => { panel.hidden = true; });
  };
  const onCountry = (e: { point: { x: number; y: number }; features?: { properties: Record<string, unknown> }[] }) => {
    stopSpin();
    // An icon or cluster on top of the country gets the click, not the country.
    if (map.queryRenderedFeatures([e.point.x, e.point.y], { layers: ['ev-icon', 'ev-cluster', 'ig-icon', 'ig-moment', 'ig-cluster', 'pl-dot', 'pl-label'] }).length) return;
    const code = e.features?.[0]?.properties?.code as string | undefined;
    if (code) showCountry(code);
  };
  map.on('click', 'cc-fill', onCountry);
  map.on('click', 'cc-dot', onCountry);

  let stHovered: string | null = null;
  map.on('mousemove', 'st-fill', (e) => {
    const id = e.features?.[0]?.properties?.code as string | undefined;
    if (stHovered && stHovered !== id) map.setFeatureState({ source: 'st', id: stHovered }, { hover: false });
    if (id) { stHovered = id; map.setFeatureState({ source: 'st', id }, { hover: true }); }
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', 'st-fill', () => {
    if (stHovered) map.setFeatureState({ source: 'st', id: stHovered }, { hover: false });
    stHovered = null;
    map.getCanvas().style.cursor = '';
  });
  map.on('click', 'st-fill', (e) => {
    stopSpin();
    if (map.queryRenderedFeatures([e.point.x, e.point.y], { layers: ['ev-icon', 'ev-cluster', 'ig-icon', 'ig-moment', 'ig-cluster', 'pl-dot', 'pl-label'] }).length) return;
    const name = e.features?.[0]?.properties?.name as string | undefined;
    if (!name) return;
    popup
      .setLngLat(e.lngLat)
      .setHTML(`<p class="gpop__title">${esc(name)}</p><p class="gpop__meta">One of the ${data.states.features.length} US states they've been to</p>`)
      .addTo(map);
  });

  map.on('click', 'ev-cluster', async (e) => {
    stopSpin();
    const f = e.features![0];
    const z = await (map.getSource('ev') as GeoJSONSource).getClusterExpansionZoom(f.properties!.cluster_id);
    map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: z + 0.3 });
  });
  map.on('click', 'ev-icon', (e) => {
    stopSpin();
    const ev = data.events[e.features![0].properties!.i as number];
    const icons = ev.kinds.map((k) => cfg.icons[k]).join(' ');
    popup
      .setLngLat([ev.lng, ev.lat])
      .setHTML(`<p class="gpop__icons">${icons}</p><p class="gpop__title">${ev.href ? `<a href="${ev.href}">${esc(ev.title)}</a>` : esc(ev.title)}</p>
        <p class="gpop__meta readout">${facts([ev.place, ev.when, ev.trip])}</p>`)
      .addTo(map);
    // Photo posts sit under the events: offer any on this same spot.
    const here = photosAt(e.point);
    if (here.length) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gpop__ig';
      b.textContent = `📷 ${here.length} photo ${here.length > 1 ? 'posts' : 'post'} here`;
      b.addEventListener('click', () => { popup.remove(); showPhotos(here, [here[0].lng, here[0].lat]); });
      popup.getElement().querySelector('.maplibregl-popup-content')?.append(b);
    }
  });
  // A place: what's written from there, or a note that nothing is yet.
  const onPlace = (e: { point: { x: number; y: number }; features?: { properties: Record<string, unknown> }[] }) => {
    stopSpin();
    if (map.queryRenderedFeatures([e.point.x, e.point.y], { layers: ['ev-icon', 'ev-cluster', 'ig-icon', 'ig-moment', 'ig-cluster'] }).length) return;
    const p = data.places[e.features![0].properties!.i as number];
    const SHOW = 5;
    const list = p.entries.slice(0, SHOW).map((x) =>
      `<li><a href="${x.href}">${esc(x.title)}</a><span>${esc(x.trip)}</span></li>`).join('');
    const more = p.entries.length > SHOW
      ? `<p class="gpop__more"><a href="/places/${p.country.toLowerCase()}/">${p.entries.length - SHOW} more ${p.entries.length - SHOW === 1 ? 'entry' : 'entries'} from ${esc(p.countryName)}</a></p>` : '';
    const count = p.n ? `${p.n} ${p.n === 1 ? 'entry' : 'entries'}` : 'nothing written from here yet';
    popup
      .setLngLat([p.lng, p.lat])
      .setHTML(`<p class="gpop__title">${esc(p.name)}</p>
        <p class="gpop__meta readout">${facts([p.countryName, p.years, count])}</p>
        ${p.note ? `<p class="gpop__meta">${esc(p.note)}</p>` : ''}
        ${list ? `<ul class="gpop__list">${list}</ul>` : ''}${more}`)
      .addTo(map);
  };
  map.on('click', 'pl-dot', onPlace);
  map.on('click', 'pl-label', onPlace);

  // An Instagram post: its photos and write-up. Posts on the same spot share one popup.
  const igPopup = new ml.Popup({ closeButton: true, maxWidth: '340px', offset: 16, className: 'globe-pop globe-pop--ig' });
  function photosAt(pt: { x: number; y: number }) {
    const near = map.queryRenderedFeatures([[pt.x - 8, pt.y - 8], [pt.x + 8, pt.y + 8]], { layers: ['ig-icon', 'ig-moment'] });
    const seen = new Set<number>();
    return near.map((f) => f.properties!.i as number).filter((i) => !seen.has(i) && seen.add(i)).map((i) => data.photos[i]);
  }
  /**
   * A video on the card: its light clip, silent and going round, or its still where there is no
   * clip or the reader asks for less motion. The whole of it is the button that opens the full one.
   */
  const videoCard = (m: Photo['media'][number]) => {
    const still = esc(m.thumb ?? m.poster ?? '');
    return `${m.clip && !reducedMotion()
      ? `<video src="${esc(m.clip)}" poster="${still}" muted loop playsinline autoplay disablepictureinpicture tabindex="-1" aria-hidden="true"></video>`
      : `<img src="${still}" alt="" />`}<button type="button" class="igp__play"><span class="ui">${m.silent ? 'Play video' : 'Play with sound'}</span></button>`;
  };
  /** `first` is the one to start on; the arrows go through the rest from there. */
  const showPhotos = (list: Photo[], at: [number, number], first?: Photo['media'][number]) => {
    const slides = list.flatMap((post) => post.media.map((m) => ({ post, m })));
    let n = Math.max(0, slides.findIndex((s) => s.m === first));
    const root = document.createElement('div');
    root.className = 'igp';
    const draw = () => {
      const { post, m } = slides[n];
      const about = [post.when, post.place, post.author];
      // The lightbox sets its line as plain text, so there it reads as a list rather than a readout.
      const meta = about.filter(Boolean).join(', ');
      root.innerHTML = `<div class="igp__media">${m.video
        ? videoCard(m)
        : `<a href="${esc(m.src)}" aria-label="Enlarge photo"><img src="${esc(m.src)}" alt="" /></a>`}</div>
        ${slides.length > 1 ? `<div class="igp__nav"><button type="button" data-d="-1" aria-label="Previous">‹</button><span class="mono">${n + 1} / ${slides.length}</span><button type="button" data-d="1" aria-label="Next">›</button></div>` : ''}
        ${post.caption ? `<p class="igp__caption">${esc(post.caption)}</p>` : ''}
        <p class="gpop__meta readout">${facts(about)}</p>
        ${post.link ? `<p class="gpop__more"><a href="${esc(post.link.href)}">${esc(post.link.title)}</a></p>` : ''}`;
      // Enlarge in place, with the rest of this post's photos a swipe away.
      root.querySelector<HTMLAnchorElement>('.igp__media a')?.addEventListener('click', (e) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        const photos = post.media.filter((x) => !x.video);
        openLightbox(photos.map((x) => ({ src: x.src, caption: post.caption, meta })), photos.indexOf(m));
      });
      const clip = root.querySelector<HTMLVideoElement>('.igp__media video');
      if (clip) {
        // iOS goes by the property. A phone saving power may refuse to play it: the still is there.
        clip.muted = true;
        clip.play().catch(() => {});
      }
      // The full video, asked for: the viewer fetches it, with the rest of this post a swipe away.
      root.querySelector<HTMLButtonElement>('.igp__play')?.addEventListener('click', () => {
        clip?.pause();
        const viewer = openLightbox(post.media.map((x) => (x.video
          ? { src: x.poster ?? x.thumb ?? '', video: x.src, poster: x.poster ?? x.thumb, caption: post.caption, meta }
          : { src: x.src, caption: post.caption, meta })), post.media.indexOf(m));
        viewer?.addEventListener('close', () => { if (clip?.isConnected) clip.play().catch(() => {}); }, { once: true });
      });
      root.querySelectorAll<HTMLButtonElement>('[data-d]').forEach((b) => b.addEventListener('click', () => {
        n = (n + Number(b.dataset.d) + slides.length) % slides.length;
        draw();
      }));
    };
    draw();
    // Bring the spot up the screen, so the photo opening below it clears the legend.
    map.easeTo({ center: at, offset: [0, -map.getContainer().clientHeight * 0.24], duration: reducedMotion() ? 0 : 400 });
    igPopup.setLngLat(at).setDOMContent(root).addTo(map);
  };
  // As the globe turns, a place with photographs opens a small card as it crosses the middle.
  const igToggle = stage.querySelector<HTMLInputElement>('[data-layer-toggle][value="instagram"]');
  /** Something opened from the map is being read, and hasn't been turned out of the way. */
  const reading = () => [popup, igPopup].some((p) => {
    if (!p.isOpen() || arc(p.getLngLat(), map.getCenter()) > 40) return false;
    const { x, y } = map.project(p.getLngLat());
    return x > 0 && y > 0 && x < el.clientWidth && y < el.clientHeight;
  });
  clearCameos = startCameos(map, ml, data.photos, {
    by: () => {
      if (!(igToggle?.checked ?? true) || document.hidden) return null;
      if (spinning) return map.getZoom() <= homeZ + 0.3 ? 'itself' : null;
      // Closer in than this the pictures' own markers stand apart, and cards would only hide them.
      return byHand && map.getZoom() <= homeZ + 2 && !reading() ? 'hand' : null;
    },
    open: (posts, at, first) => { stopSpin(); showPhotos(posts, at, first); },
  }).clear;

  map.on('click', ['ig-icon', 'ig-moment'], (e) => {
    stopSpin();
    if (map.queryRenderedFeatures([e.point.x, e.point.y], { layers: ['ev-icon', 'ev-cluster'] }).length) return;
    const list = photosAt(e.point);
    if (list.length) showPhotos(list, [list[0].lng, list[0].lat]);
  });
  map.on('click', 'ig-cluster', async (e) => {
    stopSpin();
    if (map.queryRenderedFeatures([e.point.x, e.point.y], { layers: ['ev-icon', 'ev-cluster'] }).length) return;
    const f = e.features![0];
    const z = await (map.getSource('ig') as GeoJSONSource).getClusterExpansionZoom(f.properties!.cluster_id);
    map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: z + 0.3 });
  });

  for (const l of ['ev-icon', 'ev-cluster', 'ig-icon', 'ig-moment', 'ig-cluster', 'cc-dot', 'pl-dot', 'pl-label']) {
    map.on('mouseenter', l, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', l, () => { map.getCanvas().style.cursor = ''; });
  }

  // --- legend toggles ----------------------------------------------------------------------------
  stage.querySelectorAll<HTMLInputElement>('[data-kind-toggle]').forEach((box) => {
    box.checked = enabled.has(box.value);
    box.addEventListener('change', () => {
      if (box.checked) enabled.add(box.value); else enabled.delete(box.value);
      (map.getSource('ev') as GeoJSONSource).setData(evFeatures());
    });
  });
  stage.querySelector('[data-kinds-all]')?.addEventListener('click', () => {
    const allOn = enabled.size === cfg.order.length;
    stage.querySelectorAll<HTMLInputElement>('[data-kind-toggle]').forEach((b) => {
      b.checked = !allOn;
      if (b.checked) enabled.add(b.value); else enabled.delete(b.value);
    });
    (map.getSource('ev') as GeoJSONSource).setData(evFeatures());
  });

  const LAYERS: Record<string, string[]> = { names: ['cc-name'], states: ['st-fill', 'st-line'], instagram: ['ig-cluster', 'ig-count', 'ig-icon', 'ig-moment'], grid: ['gr-line', 'gr-label'] };
  // The two colours of place dot share their layers, so each switch narrows them rather than hiding them.
  const placeBox = (v: string) => stage.querySelector<HTMLInputElement>(`[data-layer-toggle][value="places-${v}"]`);
  const showPlaces = () => {
    const written = placeBox('written')?.checked ?? true;
    const been = placeBox('been')?.checked ?? true;
    const only = written && been ? null : written ? ['>', ['get', 'n'], 0] : ['==', ['get', 'n'], 0];
    for (const id of ['pl-dot', 'pl-label']) {
      map.setLayoutProperty(id, 'visibility', written || been ? 'visible' : 'none');
      map.setFilter(id, only as never);
    }
  };

  /*
   * The State Department's travel advisories: every country it advises on, in its
   * own four colours. Fetched the first time the switch goes on (it's a big file),
   * and while it's on the trip shading steps aside so the colours read true.
   */
  const ADVISORY: Record<number, string> = { 1: '#2f80ed', 2: '#f2c94c', 3: '#f2994a', 4: '#eb5757' };
  const advColour = ['match', ['get', 'level'], 1, ADVISORY[1], 2, ADVISORY[2], 3, ADVISORY[3], ADVISORY[4]];
  const advKey = stage.querySelector<HTMLElement>('[data-adv-key]');
  const shadeKey = stage.querySelectorAll<HTMLElement>('[data-shade-key]');
  let advLoad: Promise<boolean> | null = null;
  const loadAdvisories = () => advLoad ??= (async () => {
    try {
      const res = await fetch('/advisories.json');
      if (!res.ok) throw new Error(String(res.status));
      const adv = (await res.json()) as GeoJSON.FeatureCollection & { asOf: string; source: 'live' | 'snapshot' };
      map.addSource('adv', { type: 'geojson', data: adv });
      map.addLayer({
        id: 'adv-fill', type: 'fill', source: 'adv', filter: ['==', ['geometry-type'], 'Polygon'],
        layout: { visibility: 'none' }, paint: { 'fill-color': advColour as never, 'fill-opacity': 0.55 },
      }, below);
      map.addLayer({
        id: 'adv-line', type: 'line', source: 'adv', filter: ['==', ['geometry-type'], 'Polygon'],
        layout: { visibility: 'none' }, paint: { 'line-color': advColour as never, 'line-width': 0.7, 'line-opacity': 0.9 },
      }, below);
      map.addLayer({
        id: 'adv-dot', type: 'circle', source: 'adv', filter: ['==', ['geometry-type'], 'Point'],
        layout: { visibility: 'none' },
        paint: { 'circle-radius': 5, 'circle-color': advColour as never, 'circle-stroke-color': '#0a0e13', 'circle-stroke-width': 1 },
      }, below);
      const when = new Date(adv.asOf);
      const asOf = advKey?.querySelector('[data-adv-asof]');
      if (asOf) {
        asOf.textContent = `${adv.source === 'live' ? 'As of' : 'Saved copy from'} ${when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
      }
      return true;
    } catch {
      advLoad = null;
      return false;
    }
  })();
  const showAdvisories = async (box: HTMLInputElement) => {
    if (box.checked && !(await loadAdvisories())) {
      box.checked = false;
      const say = advKey?.querySelector('[data-adv-asof]');
      if (advKey && say) { say.textContent = "The advisories couldn't be loaded just now — try again in a moment."; advKey.hidden = false; }
      return;
    }
    const on = box.checked;
    for (const id of ['adv-fill', 'adv-line', 'adv-dot']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    for (const id of ['cc-fill', 'cc-line', 'cc-dot']) map.setLayoutProperty(id, 'visibility', on ? 'none' : 'visible');
    if (advKey) advKey.hidden = !on;
    shadeKey.forEach((el) => { el.hidden = on; });
    if (!on) popup.remove();
  };
  const onAdvisory = (e: { point: { x: number; y: number }; lngLat: { lng: number; lat: number }; features?: { properties: Record<string, unknown> }[] }) => {
    stopSpin();
    if (map.queryRenderedFeatures([e.point.x, e.point.y], { layers: ['ev-icon', 'ev-cluster', 'ig-icon', 'ig-moment', 'ig-cluster', 'pl-dot', 'pl-label'] }).length) return;
    const a = e.features?.[0]?.properties;
    if (!a) return;
    const issued = a.issued ? new Date(`${a.issued}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    popup
      .setLngLat(e.lngLat)
      .setHTML(`<p class="gpop__title">${esc(String(a.name))}</p>
        <p class="gpop__meta"><span class="adv-chip adv-chip--${Number(a.level)}">Level ${Number(a.level)}</span> ${esc(String(a.says))}</p>
        ${issued ? `<p class="gpop__meta">Issued ${esc(issued)}</p>` : ''}
        <p class="gpop__more"><a href="${esc(String(a.url))}" target="_blank" rel="noopener">Read the advisory ↗</a></p>`)
      .addTo(map);
  };
  map.on('click', 'adv-fill', onAdvisory);
  map.on('click', 'adv-dot', onAdvisory);
  for (const l of ['adv-fill', 'adv-dot']) {
    map.on('mouseenter', l, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', l, () => { map.getCanvas().style.cursor = ''; });
  }

  stage.querySelectorAll<HTMLInputElement>('[data-layer-toggle]').forEach((box) => {
    const apply = () => {
      for (const id of LAYERS[box.value] ?? []) map.setLayoutProperty(id, 'visibility', box.checked ? 'visible' : 'none');
    };
    box.addEventListener('change', () => {
      if (box.value.startsWith('places-')) { showPlaces(); return; }
      if (box.value === 'advisories') { showAdvisories(box); return; }
      apply();
    });
    // These two layers start hidden: the grid's box comes ticked, the advisories' only if the browser kept it so.
    if (box.value === 'grid' && box.checked) apply();
    if (box.value === 'advisories' && box.checked) showAdvisories(box);
  });

  // --- flying to things --------------------------------------------------------------------------
  let lit: { codes: string[]; route: string | null } = { codes: [], route: null };
  const light = (codes: string[], route: string | null) => {
    for (const c of lit.codes) if (byCode.has(c)) map.setFeatureState({ source: 'cc', id: c }, { lit: false });
    if (lit.route) map.setFeatureState({ source: 'routes', id: lit.route }, { lit: false });
    for (const c of codes) if (byCode.has(c)) map.setFeatureState({ source: 'cc', id: c }, { lit: true });
    if (route) map.setFeatureState({ source: 'routes', id: route }, { lit: true });
    lit = { codes, route };
  };
  const fly = (box: number[] | null, opts: { maxZoom?: number } = {}) => {
    if (!box) return;
    const bounds: LngLatBoundsLike = [[box[0], box[1]], [box[2], box[3]]];
    map.fitBounds(bounds, {
      // Clear of the side panel on the left and the docked timeline along the foot.
      padding: { top: 90, bottom: 90 + (parseFloat(stage.style.getPropertyValue('--dock-h')) || 0), left: innerWidth > 900 ? 360 : 40, right: 60 },
      maxZoom: opts.maxZoom ?? 6, duration: reducedMotion() ? 0 : 1600, essential: true,
    });
  };
  const boxOfCodes = (codes: string[]) => {
    const bs = codes.map((c) => byCode.get(c)?.box).filter(Boolean) as number[][];
    if (!bs.length) return null;
    const b = typeof bs[0] === 'string' ? bs.map((x) => JSON.parse(x as unknown as string)) : bs;
    return [Math.min(...b.map((x) => x[0])), Math.min(...b.map((x) => x[1])), Math.max(...b.map((x) => x[2])), Math.max(...b.map((x) => x[3]))];
  };

  // Timeline (docked on the globe): a bar flies to its trip, a dot to the countries of that month.
  // The one the globe is on stays gold, and a marker stands over it.
  const dock = stage.querySelector<HTMLElement>('[data-dock]');
  const mark = dock?.querySelector<HTMLElement>('[data-playhead]') ?? null;
  let nowBar: HTMLElement | null = null;
  const nowAt = (bar: HTMLElement | null) => {
    nowBar?.classList.remove('is-now');
    nowBar = bar;
    bar?.classList.add('is-now');
    if (!mark) return;
    const body = mark.parentElement!.getBoundingClientRect();
    const b = bar?.getBoundingClientRect();
    if (!b || !b.width || !body.width) { mark.hidden = true; return; }
    mark.style.left = `${b.left + b.width / 2 - body.left}px`;
    mark.hidden = false;
  };
  if (dock && 'ResizeObserver' in window) new ResizeObserver(() => nowAt(nowBar)).observe(dock);
  dock?.querySelectorAll<HTMLElement>('.tl__bar, .tl__visit').forEach((bar) => {
    const go = () => {
      stopSpin();
      const codes = (bar.dataset.countries ?? '').split(',').filter(Boolean);
      const id = bar.matches('.tl__bar') ? bar.getAttribute('href')?.replace(/\//g, '') ?? null : null;
      const trip = id ? data.trips.find((t) => t.id === id) : undefined;
      light(codes, trip && trip.route.length > 1 ? trip.id : null);
      fly(trip?.box ?? boxOfCodes(codes));
      caption.innerHTML = `<b>${esc(bar.dataset.title ?? '')}</b><span class="mono">${esc(bar.dataset.when ?? '')}</span>`;
      caption.hidden = false;
      nowAt(bar);
    };
    bar.addEventListener('pointerenter', (e) => { if ((e as PointerEvent).pointerType === 'mouse') go(); });
    bar.addEventListener('focus', go);
    // A tap on a dot flies too (bars are links and keep their click).
    if (bar.matches('.tl__visit')) bar.addEventListener('click', go);
  });

  // --- the next trip: its label on the globe, and flying there ----------------------------------
  const nextBar = next ? dock?.querySelector<HTMLElement>(`.tl__bar[href="/${CSS.escape(next.id)}/"]`) ?? null : null;
  const nextWhen = () => (next ? inDays(daysTo(next.start)) : '');
  const flyNext = () => {
    if (!next) return;
    stopSpin();
    panel.hidden = true;
    popup.remove();
    light([], null);
    fly(next.box, { maxZoom: 4.6 });
    caption.innerHTML = `<span class="gc__label">Up next</span><a href="/${next.id}/">${esc(next.title)}</a><span class="mono">${esc(nextWhen())}</span>`;
    caption.hidden = false;
    nowAt(nextBar);
  };
  if (next?.at) {
    const tag = document.createElement('button');
    tag.type = 'button';
    tag.className = 'nx-tag readout';
    // A readout: the word in the interface face, the days to go in the logbook's.
    const part = (cls: string, text: string) => Object.assign(document.createElement('span'), { className: cls, textContent: text });
    const say = () => {
      const n = daysTo(next.start);
      if (n > 0) tag.replaceChildren(part('ui', 'Up next'), part('mono', n === 1 ? 'tomorrow' : `${n} days`));
      else tag.replaceChildren(part('ui', 'On the road'));
      tag.setAttribute('aria-label', `Up next: ${next.title}, ${nextWhen()}`);
    };
    say();
    setInterval(say, 60_000);
    tag.addEventListener('click', (e) => { e.stopPropagation(); flyNext(); });
    new ml.Marker({ element: tag, anchor: 'top-left', offset: [10, 14] }).setLngLat(next.at).addTo(map);
  }
  if (next) {
    // Anything already on the map at that spot gets the click first — an icon, a place, or
    // Hong Kong, which they've been to before and has its own card.
    const onNext = (e: { point: { x: number; y: number } }) => {
      const mine = ['ev-icon', 'ev-cluster', 'ig-icon', 'ig-moment', 'ig-cluster', 'pl-dot', 'pl-label', 'cc-fill', 'cc-dot'];
      // With the advisories on, the next trip's country answers with its advisory instead.
      if (map.getLayer('adv-fill')) mine.push('adv-fill', 'adv-dot');
      if (map.queryRenderedFeatures([e.point.x, e.point.y], { layers: mine }).length) return;
      flyNext();
    };
    for (const l of ['nx-fill', 'nx-ring']) {
      map.on('click', l, onNext);
      map.on('mouseenter', l, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', l, () => { map.getCanvas().style.cursor = ''; });
    }
  }
  stage.querySelector('[data-next-go]')?.addEventListener('click', flyNext);

  // --- the tour: every trip in order -------------------------------------------------------------
  const tourBtn = stage.querySelector<HTMLButtonElement>('[data-globe-tour]')!;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  // The tour plays along the timeline, so it opens a folded one for the run and folds it again after.
  const dockFold = stage.querySelector<HTMLButtonElement>('[data-dock-fold]');
  let openedDock = false;
  const dockFor = (on: boolean) => {
    if (!dockFold) return;
    const folded = stage.dataset.dock === 'folded';
    const flip = on ? folded : openedDock && !folded;
    openedDock = on && folded;
    if (!flip) return;
    dockFold.dataset.auto = '1';
    dockFold.click();
    delete dockFold.dataset.auto;
  };
  const endTour = () => {
    touring = 0;
    tourBtn.textContent = '▶ Tour the trips';
    dockFor(false);
  };
  tourBtn.addEventListener('click', async () => {
    if (touring) { endTour(); return; }
    const run = ++touring;
    stopSpin();
    panel.hidden = true;
    popup.remove();
    tourBtn.textContent = '■ Stop';
    dockFor(true);
    for (const t of data.trips) {
      if (touring !== run) return;
      nowAt(dock?.querySelector<HTMLElement>(`.tl__bar[href="/${CSS.escape(t.id)}/"]`) ?? null);
      light(t.countries, t.route.length > 1 ? t.id : null);
      fly(t.box, { maxZoom: 5.5 });
      caption.innerHTML = `<span class="mono gc__year">${t.year}</span><a href="/${t.id}/">${esc(t.title)}</a>`;
      caption.hidden = false;
      await wait(reducedMotion() ? 2500 : 3600);
    }
    // Last stop: where they're going next.
    if (next && touring === run) {
      light([], null);
      fly(next.box, { maxZoom: 4.6 });
      nowAt(nextBar);
      caption.innerHTML = `<span class="gc__label">Up next</span><a href="/${next.id}/">${esc(next.title)}</a><span class="mono">${esc(nextWhen())}</span>`;
      caption.hidden = false;
      await wait(reducedMotion() ? 3000 : 4500);
    }
    if (touring === run) {
      endTour();
      nowAt(null);
      light([], null);
      map.easeTo({ center: HOME, zoom: homeZ, duration: 1500 });
    }
  });

  stage.querySelector('[data-globe-reset]')?.addEventListener('click', () => {
    if (touring) endTour();
    nowAt(null);
    light([], null);
    caption.hidden = true;
    panel.hidden = true;
    igPopup.remove();
    // Back home it turns again, and the teasers with it.
    spinning = !reducedMotion();
    map.easeTo({ center: HOME, zoom: homeZ, pitch: 0, bearing: 0, duration: 1200 });
  });
}
