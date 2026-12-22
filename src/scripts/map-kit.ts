/**
 * Shared by the world globe (/map/) and the journey map on each trip page.
 *
 * MapLibre is ~250 KB gzipped, so nothing here imports it statically: callers
 * load it when the map is about to be seen, and a browser without WebGL keeps
 * the static page it already has. Tiles are OpenFreeMap's dark style (free, no
 * key, OSM data); relief is AWS's open Terrarium elevation tiles.
 */
import type { Map as MLMap } from 'maplibre-gl';

export const BASE_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function webglOk(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export async function loadMaplibre() {
  const [ml, worker] = await Promise.all([
    import('maplibre-gl'),
    // v6 finds its worker beside its own module, which a bundler moves; hand it
    // the emitted file instead. The worker is self-contained, so ?url is enough.
    import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ]);
  ml.setWorkerUrl(new URL(worker.default, location.href).href);
  return ml;
}

/** Load once the element is near the viewport — the library is heavy. */
export function whenNear(el: Element, run: () => void) {
  if (!('IntersectionObserver' in window)) return run();
  const io = new IntersectionObserver((xs) => {
    if (xs.some((x) => x.isIntersecting)) { io.disconnect(); run(); }
  }, { rootMargin: '400px' });
  io.observe(el);
}

/*
 * Water in the site's palette. The dark basemap draws oceans, lakes and rivers
 * a grey just lighter than land; these are a deep navy — bluer (hue ~212°) and
 * darker than the teal country fills (~188°), so a visited coastline never
 * reads as sea. Close up, the satellite imagery takes over anyway.
 */
const WATER = {
  fill: '#102a47', // oceans, seas, lakes
  line: '#1d4a6e', // rivers and canals
  label: '#6f9fc0', // sea and lake names
  halo: '#081626',
};

export function tintWater(map: MLMap) {
  const has = (id: string) => !!map.getLayer(id);
  if (has('water')) map.setPaintProperty('water', 'fill-color', WATER.fill);
  if (has('waterway')) map.setPaintProperty('waterway', 'line-color', WATER.line);
  if (has('water_name')) {
    map.setPaintProperty('water_name', 'text-color', WATER.label);
    map.setPaintProperty('water_name', 'text-halo-color', WATER.halo);
  }
}

/** The first label layer, so fills and routes can go beneath place names. */
export const firstSymbolLayer = (map: MLMap) => map.getStyle().layers.find((l) => l.type === 'symbol')?.id;

/**
 * Satellite imagery that fades in as you zoom past country scale, so a trek
 * close-up shows the actual glaciers, and hillshade from open elevation tiles
 * on top for depth. Imagery: EOX Sentinel-2 cloudless 2020 (CC BY-NC-SA 4.0 —
 * fine for this non-commercial journal, with the credit below).
 */
const SAT_TILES = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg';
const SAT_CREDIT =
  '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless – s2maps.eu</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2020)';

export function addRelief(map: MLMap) {
  if (map.getSource('dem')) return;
  const below = firstSymbolLayer(map);
  map.addSource('sat', { type: 'raster', tiles: [SAT_TILES], tileSize: 256, maxzoom: 14, attribution: SAT_CREDIT });
  map.addLayer({
    id: 'sat',
    type: 'raster',
    source: 'sat',
    minzoom: 4.5,
    paint: {
      'raster-opacity': ['interpolate', ['linear'], ['zoom'], 4.5, 0, 7, 0.9],
      'raster-saturation': -0.15,
      'raster-brightness-max': 0.92,
    },
  }, below);
  map.addSource('dem', { type: 'raster-dem', tiles: [DEM_TILES], tileSize: 256, encoding: 'terrarium', maxzoom: 14 });
  map.addLayer({
    id: 'relief',
    type: 'hillshade',
    source: 'dem',
    paint: {
      'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 3, 0.6, 8, 0.35] as never,
      'hillshade-shadow-color': '#05080b',
      'hillshade-highlight-color': '#5b6b79',
      'hillshade-accent-color': '#0b1016',
    },
  }, below);
}

export function setTerrain(map: MLMap, on: boolean) {
  if (!map.getSource('dem')) return;
  map.setTerrain(on ? { source: 'dem', exaggeration: 1.35 } : null);
}

/**
 * Emoji badges as map images: a dark disc with a rime ring and the emoji in
 * the middle. Drawn on a canvas so the symbol layer can use them (map fonts
 * have no emoji). `ring` overrides the ring colour, e.g. headlamp for "now".
 */
export function addEmojiIcons(map: MLMap, icons: Record<string, string>, ring = '#7fd8e8') {
  const S = 64;
  for (const [name, emoji] of Object.entries(icons)) {
    if (map.hasImage(name)) continue;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 3, 0, Math.PI * 2);
    g.fillStyle = '#12161c';
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = ring;
    g.stroke();
    g.font = `${S * 0.5}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, S / 2, S / 2 + 2);
    const img = g.getImageData(0, 0, S, S);
    map.addImage(name, { width: S, height: S, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
  }
}

/**
 * The diver-down flag — red, with a white diagonal from the top of the hoist to
 * the bottom of the fly — the flag a dive boat flies, drawn rather than taken
 * from an emoji font so it looks the same everywhere.
 */
function drawDiveFlag(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.save();
  // The pole, so it reads as a flag rather than a sign.
  g.fillStyle = '#d9dee3';
  g.fillRect(x - w * 0.09, y - h * 0.08, w * 0.07, h * 1.55);
  g.beginPath();
  g.rect(x, y, w, h);
  g.fillStyle = '#d7262e';
  g.fill();
  g.clip();
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y + h);
  g.lineWidth = h * 0.3;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.restore();
  g.lineWidth = Math.max(1, w * 0.04);
  g.strokeStyle = 'rgba(10, 14, 19, 0.65)';
  g.strokeRect(x, y, w, h);
}

/**
 * Dive sites on a map: `name` becomes the dive flag in the same dark ring as the
 * emoji markers, and `name + '-badge'` a small bare flag to pin to the corner of
 * another marker (a dive day where Beth cried still shows it was a dive).
 * Add it before addEmojiIcons, which leaves a name that already exists alone.
 */
export function addDiveFlag(map: MLMap, name: string, ring = '#7fd8e8') {
  const S = 64;
  if (!map.hasImage(name)) {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 3, 0, Math.PI * 2);
    g.fillStyle = '#12161c';
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = ring;
    g.stroke();
    drawDiveFlag(g, S * 0.3, S * 0.28, S * 0.46, S * 0.32);
    const img = g.getImageData(0, 0, S, S);
    map.addImage(name, { width: S, height: S, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
  }
  const badge = `${name}-badge`;
  if (!map.hasImage(badge)) {
    const B = 40;
    const c = document.createElement('canvas');
    c.width = c.height = B;
    const g = c.getContext('2d')!;
    drawDiveFlag(g, B * 0.22, B * 0.18, B * 0.66, B * 0.46);
    const img = g.getImageData(0, 0, B, B);
    map.addImage(badge, { width: B, height: B, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
  }
}

/** The holidays, picked out in gold on every map: where Christmas and New Year's were spent. */
export const HOLIDAYS = ['christmas', 'new-year'] as const;
const GOLD = '#ffc24b';

/**
 * The holiday markers — k-christmas and k-new-year, gold-ringed where every
 * other kind is teal — and the badges a marker or cluster holding one wears:
 * k-christmas-badge, k-new-year-badge, and k-holidays-badge for both at once.
 * Call before addEmojiIcons, which leaves an image it already finds alone.
 */
export function addHolidayIcons(map: MLMap, icons: Record<string, string>) {
  addEmojiIcons(map, Object.fromEntries(HOLIDAYS.map((h) => [`k-${h}`, icons[h]])), GOLD);
  const badge = (name: string, emojis: string[]) => {
    if (map.hasImage(name)) return;
    const H = 36;
    const step = 24;
    const W = H + (emojis.length - 1) * step;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    g.beginPath();
    g.roundRect(2, 2, W - 4, H - 4, (H - 4) / 2);
    g.fillStyle = '#12161c';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = GOLD;
    g.stroke();
    g.font = `${H * 0.5}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    emojis.forEach((e, i) => g.fillText(e, H / 2 + i * step, H / 2 + 2));
    const img = g.getImageData(0, 0, W, H);
    map.addImage(name, { width: W, height: H, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
  };
  badge('k-christmas-badge', [icons.christmas]);
  badge('k-new-year-badge', [icons['new-year']]);
  badge('k-holidays-badge', [icons.christmas, icons['new-year']]);
}

/**
 * Which holiday badge a feature wears, from its `xm` (Christmas) and `ny`
 * (New Year's) counts — a cluster sums them, a single marker has 0 or 1.
 */
export const holidayBadge = [
  'case',
  ['all', ['>', ['get', 'xm'], 0], ['>', ['get', 'ny'], 0]], 'k-holidays-badge',
  ['>', ['get', 'xm'], 0], 'k-christmas-badge',
  'k-new-year-badge',
] as const;

/** Escape text for the few bits of HTML the popups build. */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** Great-circle distance in km. */
export function km(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r;
  const dLng = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** A degree as the globe labels it: 30°N, 45°W, the Equator, 180°. */
const degree = (v: number, pos: string, neg: string) => (v === 0 ? '0°' : `${Math.abs(v)}°${v > 0 ? pos : neg}`);

/**
 * Lines of latitude and longitude every `step` degrees, as GeoJSON for the globe's
 * lat/long switch. Parallels stop short of the poles (where the meridians crowd
 * together) and the equator is marked so it can be drawn a little stronger. The
 * labels are points: each meridian named just above the equator, each parallel
 * named in four places round the world, so some are always on the near side.
 */
export function graticule(step = 15): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  const along = (from: number, to: number, by: number) => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
  const top = 90 - step;
  for (const lat of along(-top, top, step)) {
    features.push({ type: 'Feature', properties: { eq: lat === 0 }, geometry: { type: 'LineString', coordinates: along(-180, 180, 3).map((lng) => [lng, lat]) } });
    for (const lng of [-142.5, -52.5, 37.5, 127.5]) {
      features.push({ type: 'Feature', properties: { kind: 'lat', label: lat === 0 ? 'Equator' : degree(lat, 'N', 'S') }, geometry: { type: 'Point', coordinates: [lng, lat] } });
    }
  }
  for (const lng of along(-180, 180 - step, step)) {
    features.push({ type: 'Feature', properties: { eq: false }, geometry: { type: 'LineString', coordinates: along(-top, top, 3).map((lat) => [lng, lat]) } });
    features.push({ type: 'Feature', properties: { kind: 'lng', label: lng === -180 ? '180°' : degree(lng, 'E', 'W') }, geometry: { type: 'Point', coordinates: [lng, 0] } });
  }
  return { type: 'FeatureCollection', features };
}
