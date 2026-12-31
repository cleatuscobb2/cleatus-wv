/**
 * The journey map on a trip page: the route drawn as far as the entry you're
 * reading, each leg in the line of whatever carried them along it, the camera
 * following along as you scroll, relief and 3D terrain when it's close enough
 * to see the mountains, and a Play button that walks the whole trip. Enhancement only — the entries read fine without it.
 */
import type { Map as MLMap, GeoJSONSource } from 'maplibre-gl';
import { legsOf } from '../lib/legs.ts';
import { WAYS, WAY_ICONS, WAY_LABELS, type Via, type Way } from '../data/ways.ts';
import { addDiveFlag, addEmojiIcons, addHolidayIcons, addRelief, tintWater, BASE_STYLE, esc, holidayBadge, km, loadMaplibre, reducedMotion, setTerrain, webglOk, whenNear } from './map-kit.ts';

interface Pt {
  slug: string; href: string; title: string; when: string; day: number | null;
  place: string; lat: number; lng: number; kinds: string[]; elevationFt: number | null; distanceMi: number | null;
  /** The road in from the previous point, where a straight line would lie. */
  path?: [number, number][] | null; pathLabel?: string | null;
  /** How they got here from the previous point. */
  by?: Way | null;
  /** The stops on the way here; `by` is then the last leg. */
  via?: Via[];
}
interface Cfg { points: Pt[]; icons: Record<string, string>; live: boolean; tripTitle: string }

/** One place on the map: consecutive entries written from the same spot share it. */
interface Stop { from: number; to: number; at: [number, number]; label: string; place: string; kind: string; dive: boolean; xm: boolean; ny: boolean }

/** "Day 6", "Days 6–7", "18 Aug", "25–28 Aug", "31 Aug – 3 Sep". */
function spanLabel(a: Pt, b: Pt): string {
  if (a.day != null && b.day != null) return a.day === b.day ? `Day ${a.day}` : `Days ${a.day}–${b.day}`;
  if (a.when === b.when) return a.when;
  const [da, ma] = a.when.split(' ');
  const [db, mb] = b.when.split(' ');
  return ma === mb ? `${da}–${db} ${ma}` : `${a.when} – ${b.when}`;
}

function stopsOf(pts: Pt[], coords: [number, number][]): { stops: Stop[]; stopOf: number[] } {
  const stops: Stop[] = [];
  const stopOf: number[] = [];
  pts.forEach((p, i) => {
    const last = stops[stops.length - 1];
    if (last && km(last.at, coords[i]) < 0.5) {
      last.to = i;
      if (last.kind === 'none' && p.kinds[0]) last.kind = p.kinds[0];
      // A holiday shows over whatever the stop opened with; only Beth crying outranks it.
      for (const h of ['christmas', 'new-year']) if (p.kinds.includes(h) && last.kind !== 'cried') last.kind = h;
      if (p.kinds.includes('cried')) last.kind = 'cried';
      if (p.kinds.includes('diving')) last.dive = true;
      if (p.kinds.includes('christmas')) last.xm = true;
      if (p.kinds.includes('new-year')) last.ny = true;
    } else {
      stops.push({
        from: i, to: i, at: coords[i], label: '', place: p.place, kind: p.kinds[0] ?? 'none',
        dive: p.kinds.includes('diving'), xm: p.kinds.includes('christmas'), ny: p.kinds.includes('new-year'),
      });
    }
    stopOf.push(stops.length - 1);
  });
  for (const s of stops) s.label = spanLabel(pts[s.from], pts[s.to]);
  return { stops, stopOf };
}

/**
 * The words along the line into a stop: the trek day and its miles where the
 * entry logged a leg ("Day 9, 6 mi"), otherwise the dates either side of a
 * long hop ("23 → 25 Aug"). Short unlogged hops stay unlabelled.
 */
function legLabel(prev: Stop, next: Stop, pts: Pt[]): string {
  const p = pts[next.from];
  if (p.pathLabel) return p.pathLabel;
  if (p.day != null) return p.distanceMi != null ? `Day ${p.day}, ${p.distanceMi} mi` : `Day ${p.day}`;
  if (km(prev.at, next.at) < 150) return '';
  const a = pts[prev.to].when;
  const b = p.when;
  if (a === b) return '';
  const [da, ma] = a.split(' ');
  const [db, mb] = b.split(' ');
  return ma === mb ? `${da} → ${db} ${ma}` : `${a} → ${b}`;
}

/**
 * Each way of travelling has its own line, the same ones as in the key (src/components/WayLine.astro):
 * a flight is long dashes, a railway has its sleepers, a bus runs between two lines, a car on one, a
 * boat leaves a wave, a bike is dash and dot, and a walk is footprints. A leg nobody wrote down is
 * thin and broken: plain, two side by side would pass for a bus. Colour says how far along the trip is,
 * as it always did, and never which way.
 */
type LinePaint = Record<string, unknown>;
const LINES: Record<Way | 'unsaid', { cap: 'round' | 'butt'; width: number; paint?: LinePaint; more?: { width: number; paint: LinePaint } }> = {
  plane: { cap: 'round', width: 1, paint: { 'line-dasharray': [1.8, 2.4] } },
  train: { cap: 'butt', width: 0.6, more: { width: 3, paint: { 'line-dasharray': [0.18, 0.75] } } },
  bus: { cap: 'butt', width: 0.6, paint: { 'line-gap-width': 3 } },
  car: { cap: 'round', width: 1.1 },
  boat: { cap: 'butt', width: 2.6 },
  bike: { cap: 'round', width: 1, paint: { 'line-dasharray': [2.2, 1.8, 0.01, 1.8] } },
  foot: { cap: 'round', width: 1.25, paint: { 'line-dasharray': [0.01, 1.75] } },
  unsaid: { cap: 'butt', width: 0.5, paint: { 'line-dasharray': [5, 6], 'line-opacity': 0.7 } },
};

/** One wave, to be repeated along a boat's line. */
function addWave(map: MLMap, name: string, color: string) {
  const W = 32, H = 16;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.strokeStyle = color;
  g.lineWidth = 5;
  g.beginPath();
  // Past both ends, so that the joins don't show.
  for (let x = -4; x <= W + 4; x++) g.lineTo(x, H / 2 - Math.sin((x / W) * Math.PI * 2) * 4.6);
  g.stroke();
  const img = g.getImageData(0, 0, W, H);
  map.addImage(name, { width: W, height: H, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
}

const root = document.querySelector<HTMLElement>('[data-journey]');
const box = root?.querySelector<HTMLElement>('[data-journey-map]');
// Watch the section, not the map box: the box stays display:none until the map is live.
if (root && box && webglOk()) whenNear(root, () => start(root, box).catch((e) => {
  console.warn('journey map unavailable', e);
  root.removeAttribute('data-live');
}));

async function start(root: HTMLElement, box: HTMLElement) {
  const cfg = JSON.parse(root.querySelector('#journey-config')!.textContent!) as Cfg;
  const pts = cfg.points;
  const ml = await loadMaplibre();
  const coords = pts.map((p) => [p.lng, p.lat] as [number, number]);
  /** What they came through, drawn on the way into the first entry of a stop. */
  const through = (s: { from: number }) => pts[s.from].via ?? [];

  const { stops, stopOf } = stopsOf(pts, coords);
  const bounds = [...coords, ...stops.flatMap(through).map((v) => [v.lng, v.lat] as [number, number])]
    .reduce((b, c) => b.extend(c), new ml.LngLatBounds(coords[0], coords[0]));

  // Live first, so the container has a size when the map measures it.
  root.setAttribute('data-live', '');
  const key = box.querySelector<HTMLDetailsElement>('[data-journey-key]');
  // The key folds away where the map is small, and the whole trip is shown clear of it where there is room for both.
  if (key && window.matchMedia('(max-width: 960px)').matches) key.open = false;
  const room = () => ({ top: 60, right: 60, bottom: 60, left: key?.open && box.clientWidth > 600 ? key.offsetWidth + 50 : 60 });
  const map: MLMap = new ml.Map({
    container: box.querySelector<HTMLElement>('[data-journey-canvas]')!,
    style: BASE_STYLE,
    bounds,
    fitBoundsOptions: { padding: room() },
    attributionControl: { compact: true },
    maxPitch: 70,
    cooperativeGestures: matchMedia('(pointer: coarse)').matches,
  });
  if (import.meta.env.DEV) (window as unknown as { __journey: MLMap }).__journey = map;
  map.addControl(new ml.NavigationControl({ visualizePitch: true }), 'top-right');
  await new Promise<void>((ok) => map.once('load', () => ok()));
  map.setProjection({ type: 'globe' });
  tintWater(map);
  addRelief(map);

  // Dive days fly the dive flag, as on the globe.
  addDiveFlag(map, 'k-diving');
  // Christmas and New Year's in gold, as on the globe.
  addHolidayIcons(map, cfg.icons);
  addEmojiIcons(map, Object.fromEntries(Object.entries(cfg.icons).map(([k, v]) => [`k-${k}`, v])));
  addEmojiIcons(map, { 'k-none': '•' });

  // The drawn route, a leg at a time: straight between stops, except for a flight's curve and where
  // an entry brings the road it came in on.
  const legs = legsOf(stops, pts);
  /** The legs behind them once they have reached the n-th entry. */
  const line = (n: number) => ({
    type: 'FeatureCollection' as const,
    features: legs.filter((l) => l.i < n).map((l) => ({
      type: 'Feature' as const, properties: { by: l.by ?? 'unsaid' },
      geometry: { type: 'LineString' as const, coordinates: l.coords },
    })),
  });
  map.addSource('route', { type: 'geojson', data: line(coords.length) });
  map.addSource('progress', { type: 'geojson', data: line(1) });
  map.addSource('stops', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: stops.map((s, i) => ({
        type: 'Feature', id: i,
        properties: {
          s: i, kind: s.kind, label: s.label, place: s.place, dive: s.dive && s.kind !== 'diving',
          // Holiday badge counts, set only where the stop's own icon isn't already that holiday.
          xm: s.xm && s.kind !== 'christmas' ? 1 : 0, ny: s.ny && s.kind !== 'new-year' ? 1 : 0,
        },
        geometry: { type: 'Point', coordinates: s.at },
      })),
    },
  });
  map.addSource('legs', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: stops.slice(1).flatMap((s, i) => {
        const label = legLabel(stops[i], s, pts);
        // A journey with a layover says it once, along its longest leg.
        const [leg] = legs.filter((l) => l.i === s.from).sort((a, b) => km(b.coords[0], b.coords.at(-1)!) - km(a.coords[0], a.coords.at(-1)!));
        return label
          ? [{ type: 'Feature' as const, properties: { label, by: leg.by }, geometry: { type: 'LineString' as const, coordinates: leg.coords } }]
          : [];
      }),
    },
  });
  map.addSource('ways', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: legs.filter((l) => l.by).map((l) => ({
        type: 'Feature' as const, properties: { by: l.by }, geometry: { type: 'Point' as const, coordinates: l.mid },
      })),
    },
  });
  // What they came through: named, but smaller than a place there is an entry about.
  map.addSource('via', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: stops.flatMap(through).map((v) => ({
        type: 'Feature' as const, properties: { place: v.name }, geometry: { type: 'Point' as const, coordinates: [v.lng, v.lat] },
      })),
    },
  });
  // The stop being read, labelled on top of everything so it never collides away.
  map.addSource('current', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  // Dark casings under both lines, so they read on snow and glacier as well as on the dark map. A leg
  // nobody wrote down is too thin for a full one: it would show as a black line of its own.
  const casing = (w: number) => ['case', ['==', ['get', 'by'], 'unsaid'], w * 0.45, w] as never;
  map.addLayer({
    id: 'route-casing', type: 'line', source: 'route',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#05080b', 'line-opacity': 0.45, 'line-width': casing(4.5) },
  });
  const used = new Set(legs.map((l) => l.by ?? 'unsaid'));
  /** Every way's line over a source, in one colour, `w` thick. */
  const drawLines = (source: 'route' | 'progress', color: string, w: number, opacity: number) => {
    for (const by of [...WAYS, 'unsaid'] as const) {
      if (!used.has(by)) continue;
      const style = LINES[by];
      if (by === 'boat') addWave(map, `wave-${source}`, color);
      const add = (id: string, width: number, paint: LinePaint = {}) => map.addLayer({
        id, type: 'line', source, filter: ['==', ['get', 'by'], by],
        layout: { 'line-join': 'round', 'line-cap': style.cap },
        paint: {
          ...(by === 'boat' ? { 'line-pattern': `wave-${source}` } : { 'line-color': color }),
          'line-opacity': opacity, 'line-width': width * w, ...paint,
        } as never,
      });
      add(`${source}-${by}`, style.width, style.paint);
      if (style.more) add(`${source}-${by}-more`, style.more.width, style.more.paint);
    }
  };
  drawLines('route', '#7fd8e8', 2.4, 0.8);
  // The key names only what is drawn: two entries from one town make no line between them.
  // With no leg to name, as in a new trip's first days in one town, there is no key.
  if (key) key.hidden = !legs.some((l) => l.by);
  key?.querySelectorAll<HTMLElement>('[data-way]').forEach((li) => { li.hidden = !used.has(li.dataset.way as Way | 'unsaid'); });
  map.addLayer({
    id: 'progress-casing', type: 'line', source: 'progress',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#05080b', 'line-opacity': 0.6, 'line-width': casing(7) },
  });
  drawLines('progress', '#ffc24b', 3.2, 1);
  const halo = { 'text-halo-color': 'rgba(8, 11, 15, 0.92)', 'text-halo-width': 1.8, 'text-halo-blur': 0.4 };
  map.addLayer({
    id: 'legs', type: 'symbol', source: 'legs',
    layout: {
      'symbol-placement': 'line-center',
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12.5,
      'text-letter-spacing': 0.04,
      'text-keep-upright': true,
      'text-pitch-alignment': 'viewport',
      // Clear of the leg's icon, where it has one.
      'text-offset': ['case', ['==', ['get', 'by'], null], ['literal', [0, -0.9]], ['literal', [0, -1.5]]] as never,
    },
    paint: { 'text-color': '#ffd98a', ...halo, 'text-halo-width': 2.2 },
  });
  // What carried them, halfway along each leg. It gives way to a stop's own icon.
  addEmojiIcons(map, Object.fromEntries([...used].flatMap((by) => (by === 'unsaid' ? [] : [[`w-${by}`, WAY_ICONS[by]]]))), '#3a4653');
  map.addLayer({
    id: 'ways', type: 'symbol', source: 'ways',
    layout: { 'icon-image': ['concat', 'w-', ['get', 'by']], 'icon-size': 0.72, 'icon-padding': 1 },
  });
  map.addLayer({
    id: 'via', type: 'circle', source: 'via',
    paint: { 'circle-radius': 4, 'circle-color': '#12161c', 'circle-stroke-color': '#edf1f3', 'circle-stroke-width': 2, 'circle-pitch-alignment': 'viewport' },
  });
  map.addLayer({
    id: 'via-names', type: 'symbol', source: 'via',
    layout: {
      'text-field': ['get', 'place'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 11.5,
      // Whichever side is free.
      'text-variable-anchor': ['right', 'left', 'bottom', 'top'],
      'text-radial-offset': 0.8,
      'text-justify': 'auto',
      'text-max-width': 10,
    },
    paint: { 'text-color': '#c3ccd3', ...halo },
  });
  map.addLayer({
    id: 'here', type: 'circle', source: 'current',
    paint: {
      'circle-radius': 17,
      'circle-color': 'rgba(255, 194, 75, 0.18)',
      'circle-stroke-color': '#ffc24b',
      'circle-stroke-width': 3,
      'circle-pitch-alignment': 'viewport',
    },
  });
  map.addLayer({
    id: 'stops', type: 'symbol', source: 'stops',
    layout: {
      'icon-image': ['concat', 'k-', ['get', 'kind']],
      'icon-allow-overlap': true,
      'icon-size': 0.85,
      'symbol-sort-key': ['get', 's'],
      // "Days 6–7" over "Concordia"; the words give way when crowded, the icon never does.
      'text-field': ['format', ['get', 'label'], { 'font-scale': 1 }, '\n', {}, ['get', 'place'], { 'font-scale': 0.85 }],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
      'text-anchor': 'top',
      'text-offset': [0, 1.35],
      'text-max-width': 11,
      'text-optional': true,
    },
    paint: {
      'text-color': '#edf1f3',
      // The stop being read is labelled by the 'current' layer instead.
      'text-opacity': ['case', ['boolean', ['feature-state', 'active'], false], 0, 1] as never,
      ...halo,
    },
  });
  // A stop that was a dive but shows another icon (Beth cried, a near miss) still flies the flag.
  map.addLayer({
    id: 'stops-dive', type: 'symbol', source: 'stops', filter: ['==', ['get', 'dive'], true],
    layout: { 'icon-image': 'k-diving-badge', 'icon-size': 0.85, 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-offset': [13, -13] },
  });
  // And a holiday that shows another icon (Beth cried on Christmas) still wears the holiday, top left.
  map.addLayer({
    id: 'stops-holiday', type: 'symbol', source: 'stops', filter: ['>', ['+', ['get', 'xm'], ['get', 'ny']], 0],
    layout: {
      'icon-image': holidayBadge as never, 'icon-size': 0.85, 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'icon-anchor': 'right', 'icon-offset': [-4, -13],
    },
  });
  map.addLayer({
    id: 'current', type: 'symbol', source: 'current',
    layout: {
      'text-field': ['format', ['get', 'label'], { 'font-scale': 1 }, '\n', {}, ['get', 'place'], { 'font-scale': 0.82 }],
      'text-font': ['Noto Sans Bold'],
      'text-size': 15,
      'text-anchor': 'top',
      'text-offset': [0, 1.2],
      'text-max-width': 12,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': '#ffc24b', ...halo, 'text-halo-width': 2.2 },
  });


  const caption = box.querySelector<HTMLElement>('[data-journey-caption]')!;
  const cards = [...document.querySelectorAll<HTMLElement>('[data-point]')];
  let active = -1;

  function zoomFor(i: number) {
    const near = [i - 1, i + 1]
      .filter((j) => j >= 0 && j < pts.length)
      .map((j) => km(coords[i], coords[j]))
      .filter((d) => d > 0.5);
    const d = near.length ? Math.min(...near) : 50;
    return d < 12 ? 11.2 : d < 40 ? 10 : d < 150 ? 8.2 : d < 600 ? 6.2 : d < 2000 ? 4.6 : 3.4;
  }

  function activate(i: number, fly = true) {
    if (i < 0 || i >= pts.length || i === active) return;
    if (active >= 0) map.setFeatureState({ source: 'stops', id: stopOf[active] }, { active: false });
    active = i;
    const p = pts[i];
    const s = stops[stopOf[i]];
    map.setFeatureState({ source: 'stops', id: stopOf[i] }, { active: true });
    (map.getSource('current') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { label: s.label, place: s.place }, geometry: { type: 'Point', coordinates: s.at } }],
    });
    (map.getSource('progress') as GeoJSONSource).setData(line(i + 1));
    const zoom = zoomFor(i);
    const close = zoom >= 9;
    setTerrain(map, close);
    const cam = { center: coords[i], zoom, pitch: close ? 58 : 20, bearing: close ? -20 : 0 };
    if (fly && !reducedMotion()) map.flyTo({ ...cam, duration: 1700, essential: true });
    else map.jumpTo(cam);
    // One fact a span: the readout draws the separators (DESIGN.md §7).
    const by = s.from === i && i > 0 ? p.by : null;
    const via = s.from === i ? through(s) : [];
    /** "✈️ Plane to Phu Quoc", a leg at a time. */
    const leg = (w: Way | null | undefined, to: string) => (w ? `${WAY_ICONS[w]} ${WAY_LABELS[w]} to ${to}` : `To ${to}`);
    const meta = [
      p.day != null ? `Day ${p.day}` : '', p.when, p.place, p.elevationFt ? `${p.elevationFt.toLocaleString('en-US')} ft` : '',
      ...(via.length ? [...via.map((v) => leg(v.by, v.name)), leg(p.by, p.place)]
        : [by ? `${WAY_ICONS[by]} ${by === 'foot' ? 'On foot' : `By ${WAY_LABELS[by].toLowerCase()}`}` : '']),
    ]
      .filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');
    caption.innerHTML = `<span class="jm-cap__meta readout">${meta}</span>
      <a href="${p.href}">${p.kinds.slice(0, 3).map((k) => cfg.icons[k] ?? '').join('')} ${esc(p.title)}</a>`;
    caption.hidden = false;
    for (const c of cards) c.toggleAttribute('data-active', Number(c.dataset.point) === i);
  }

  function overview() {
    if (active >= 0) map.setFeatureState({ source: 'stops', id: stopOf[active] }, { active: false });
    (map.getSource('current') as GeoJSONSource).setData({ type: 'FeatureCollection', features: [] });
    active = -1;
    setTerrain(map, false);
    (map.getSource('progress') as GeoJSONSource).setData(line(coords.length));
    map.fitBounds(bounds, { padding: room(), pitch: 0, bearing: 0, duration: reducedMotion() ? 0 : 1400 });
    caption.hidden = true;
    for (const c of cards) c.removeAttribute('data-active');
  }

  // Scrolling the story moves the map: the card crossing the middle of the screen wins.
  // On a phone the map covers the top 42% of the screen, so the line sits just below it.
  const narrow = matchMedia('(max-width: 960px)').matches;
  /** Bring a card into view: centred beside the map, or just under it on a phone. */
  const show = (card: HTMLElement) =>
    card.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: narrow ? 'start' : 'center' });
  const io = new IntersectionObserver((xs) => {
    for (const x of xs) if (x.isIntersecting) activate(Number((x.target as HTMLElement).dataset.point));
  }, { rootMargin: narrow ? '-50% 0px -46% 0px' : '-45% 0px -50% 0px' });
  cards.forEach((c) => io.observe(c));

  // A stop on the map jumps the story to its (first) entry.
  map.on('click', 'stops', (e) => {
    const i = stops[e.features![0].properties!.s as number].from;
    stopPlay();
    const card = cards.find((c) => Number(c.dataset.point) === i);
    if (card) show(card);
    activate(i);
  });
  map.on('mouseenter', 'stops', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'stops', () => { map.getCanvas().style.cursor = ''; });

  // Play: scroll the story one located entry at a time; the observer does the rest.
  const playBtn = root.querySelector<HTMLButtonElement>('[data-journey-play]')!;
  let playing = 0;
  const stopPlay = () => { playing = 0; playBtn.textContent = '▶ Play the trip'; };
  playBtn.addEventListener('click', async () => {
    if (playing) return stopPlay();
    const run = ++playing;
    playBtn.textContent = '■ Pause';
    const from = active >= pts.length - 1 ? 0 : Math.max(0, active);
    for (let i = from; i < pts.length; i++) {
      if (playing !== run) return;
      const card = cards.find((c) => Number(c.dataset.point) === i);
      if (card) show(card);
      activate(i);
      await new Promise((r) => setTimeout(r, reducedMotion() ? 2200 : 3200));
    }
    if (playing === run) stopPlay();
  });
  for (const ev of ['wheel', 'touchmove', 'keydown'] as const) addEventListener(ev, () => { if (playing) stopPlay(); }, { passive: true });
  root.querySelector('[data-journey-overview]')?.addEventListener('click', () => { stopPlay(); overview(); });

  // A trip still under way opens on where they are now.
  if (cfg.live) activate(pts.length - 1, false);
}
