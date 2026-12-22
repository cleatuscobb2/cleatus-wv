/**
 * Where readers are: a dark globe of dots beside a ranked list with the same numbers.
 * MapLibre (and the country centroids) load only once the panel is near the
 * viewport, so neither is in the island's first JS. Dots are a city each, or a
 * hollow ring at a country's middle for views whose city isn't known.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MLMap, GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import { BASE_STYLE, loadMaplibre, tintWater, webglOk, whenNear } from '../../../scripts/map-kit.ts';
import { Panel } from '../ui/Panel.tsx';
import { Bars } from '../ui/Bars.tsx';
import { useTooltip } from '../ui/Tooltip.tsx';
import { useReducedMotion } from '../ui/hooks.ts';
import { useAnalytics } from '../store.tsx';
import { countryName, fmt } from '../format.ts';
import { VIZ } from '../palette.ts';
import { GLOBE, dotsGeoJSON, fitZoom, pageDots, siteDots } from './geo.ts';
import type { Centroids, Dot } from './geo.ts';
import type { BarRow, Row } from '../types.ts';

type Status = 'waiting' | 'loading' | 'ready' | 'no-webgl' | 'failed';
const EMPTY: GeoJSON.FeatureCollection<GeoJSON.Point> = { type: 'FeatureCollection', features: [] };
const views = (n: number) => `${fmt(n)} ${n === 1 ? 'view' : 'views'}`;

/** Radius from sqrt(views): 4px for one view, 20px for the biggest dot on the globe. */
function radius(top: number): unknown {
  const hi = Math.max(Math.sqrt(top), 1.01);
  return ['interpolate', ['linear'], ['sqrt', ['get', 'value']], 1, 4, hi, 20];
}

/** The invisible hit area over each dot: at least 12px across the radius, so an 8px dot is easy to hit. */
function hitRadius(top: number): unknown {
  return ['max', 12, radius(top)];
}
const HIT_PAINT = { 'circle-color': VIZ.series, 'circle-opacity': 0, 'circle-stroke-width': 0 };

const isCity = ['==', ['get', 'kind'], 'city'];
const isSel = ['==', ['get', 'state'], 'sel'];
const isDim = ['==', ['get', 'state'], 'dim'];
const DOT_PAINT = {
  'circle-color': ['case', isSel, VIZ.beam, VIZ.series],
  // Cities are filled; a country's ring is a faint wash with a thin rim.
  'circle-opacity': ['case', isCity, ['case', isDim, 0.3, 0.9], ['case', isDim, 0.05, 0.12]],
  'circle-stroke-color': ['case', isCity, VIZ.ground, ['case', isSel, VIZ.beam, VIZ.series]],
  'circle-stroke-width': ['case', isCity, 2, 1.5],
  'circle-stroke-opacity': ['case', isDim, 0.3, 0.9],
};

function DotKey() {
  return (
    <div className="an-globe__key ui" aria-hidden="true">
      <span><svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5" className="an-globe__key-city" /></svg>A city</span>
      <span><svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.25" className="an-globe__key-country" /></svg>A country, city not known</span>
    </div>
  );
}

const cityRow = (key: string, value: number): BarRow => {
  const i = key.lastIndexOf(', ');
  return i < 0 ? { key, value } : { key, value, label: key.slice(0, i), sub: countryName(key.slice(i + 2)) };
};

export default function Globe() {
  const { view, dispatch, data, sel } = useAnalytics();
  const tip = useTooltip();
  const reduced = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const live = useRef({ gen: 0, started: false });
  const [status, setStatus] = useState<Status>('waiting');
  const [centroids, setCentroids] = useState<Centroids | null>(null);

  const country = view.sel?.kind === 'country' ? view.sel.key : null;
  const pagePath = view.sel?.kind === 'page' ? view.sel.key : null;
  const pageDetail = pagePath && sel.page?.path === pagePath ? sel.page : null;
  const cities = data?.cities ?? [];
  const countries = data?.countries ?? [];
  const hasReaders = countries.some((c) => c.value > 0) || cities.some((c) => c.value > 0);

  // What the dots show: a page's own readers while a page is picked, else the whole site.
  const lastDots = useRef<Dot[]>([]);
  const dots = useMemo(() => {
    if (!centroids) return [];
    if (pagePath) return pageDetail ? pageDots(pageDetail, cities, centroids) : lastDots.current;
    return siteDots(cities, countries, centroids);
  }, [centroids, pagePath, pageDetail, cities, countries]);
  lastDots.current = dots;
  const geo = useMemo(() => dotsGeoJSON(dots, country), [dots, country]);
  const top = useMemo(() => Math.max(1, ...dots.map((d) => d.value)), [dots]);

  // The map: made once there are readers to show and the panel is near the viewport.
  useEffect(() => () => {
    live.current.gen++;
    live.current.started = false;
    mapRef.current?.remove();
    mapRef.current = null;
  }, []);
  useEffect(() => {
    const el = stage.current;
    if (!hasReaders || live.current.started || !el) return;
    if (!webglOk()) { setStatus('no-webgl'); return; }
    live.current.started = true;
    const gen = live.current.gen;
    const stale = () => gen !== live.current.gen;
    whenNear(el, () => {
      if (stale()) return;
      setStatus('loading');
      Promise.all([loadMaplibre(), import('./centroids.json')]).then(([ml, c]) => {
        if (stale()) return;
        setCentroids(c.default as unknown as Centroids); // JSON arrays type as number[], not pairs
        const map = new ml.Map({
          container: el, style: BASE_STYLE, center: GLOBE.center, zoom: fitZoom(el.clientWidth, el.clientHeight),
          cooperativeGestures: GLOBE.cooperativeGestures, attributionControl: { compact: true },
        });
        mapRef.current = map;
        if (import.meta.env.DEV) (window as unknown as { __anGlobe?: MLMap }).__anGlobe = map;
        map.addControl(new ml.NavigationControl({ showCompass: false }));
        // The basemap names a few point-of-interest icons its sprite lacks; draw nothing for them rather than warn.
        // (MapLibre 6 asks a resolver first and warns if it still lacks the image, so answer there.)
        map.setMissingStyleImageResolver((id) => {
          if (!map.hasImage(id)) map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
        });
        map.once('load', () => {
          if (stale()) return;
          map.setProjection({ type: 'globe' });
          tintWater(map);
          map.addSource('readers', { type: 'geojson', data: EMPTY });
          map.addLayer({ id: 'r-dot', type: 'circle', source: 'readers', paint: { ...DOT_PAINT, 'circle-radius': radius(1) } as never });
          // Same source, same order as the dots (smallest drawn last, on top), so the hit layer agrees with what is seen.
          map.addLayer({ id: 'r-hit', type: 'circle', source: 'readers', paint: { ...HIT_PAINT, 'circle-radius': hitRadius(1) } as never });
          const show = (e: MapLayerMouseEvent) => {
            const p = e.features?.[0]?.properties as { label: string; place: string; value: number } | undefined;
            if (!p) return;
            tip.show({ x: e.originalEvent.clientX, y: e.originalEvent.clientY }, (
              <>
                <strong>{views(Number(p.value))}</strong>
                <div>{p.label}</div>
                <div className="an-globe-tip__place">{p.place}</div>
              </>
            ));
          };
          map.on('mouseenter', 'r-hit', () => { map.getCanvas().style.cursor = 'pointer'; });
          map.on('mousemove', 'r-hit', show);
          map.on('mouseleave', 'r-hit', () => { map.getCanvas().style.cursor = ''; tip.hide(); });
          map.on('click', 'r-hit', (e) => {
            const cc = e.features?.[0]?.properties?.cc;
            if (typeof cc !== 'string') return;
            dispatch({ type: 'select', sel: { kind: 'country', key: cc } });
          });
          map.on('movestart', () => tip.hide());
          setStatus('ready');
        });
      }, () => { if (!stale()) setStatus('failed'); });
    });
  }, [hasReaders, tip, dispatch]);

  // The dots follow the data and the selection.
  useEffect(() => {
    const map = mapRef.current;
    if (status !== 'ready' || !map) return;
    (map.getSource('readers') as GeoJSONSource | undefined)?.setData(geo);
    map.setPaintProperty('r-dot', 'circle-radius', radius(top) as never);
    map.setPaintProperty('r-hit', 'circle-radius', hitRadius(top) as never);
  }, [status, geo, top]);

  // Picking a country eases there; clearing it eases back.
  const flown = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (status !== 'ready' || !map || !centroids) return;
    const duration = reduced ? 0 : 900;
    const at = country ? centroids[country] : undefined;
    if (country && at) { map.easeTo({ center: at, zoom: 3, duration }); flown.current = country; }
    else if (!country && flown.current) { map.easeTo({ center: GLOBE.center, zoom: fitZoom(map.getContainer().clientWidth, map.getContainer().clientHeight), duration }); flown.current = null; }
  }, [status, country, centroids, reduced]);

  if (!data) return null;
  const pick = (cc: string) => dispatch({ type: 'select', sel: { kind: 'country', key: cc } });
  const countryRows = (list: Row[], limit: number): BarRow[] =>
    list.filter((c) => c.value > 0).slice(0, limit).map((c) => ({ key: c.key, value: c.value, label: countryName(c.key) }));

  let side;
  if (country) {
    const here = cities.filter((c) => c.cc === country && c.value > 0);
    side = (
      <>
        <div className="an-globe__here">
          <h3 className="an-globe__h an-globe__h--sel ui">{countryName(country)}</h3>
          <button type="button" className="an-btn ui" onClick={() => dispatch({ type: 'clear' })}>Show all countries</button>
        </div>
        <h4 className="an-globe__sub ui">Cities</h4>
        <Bars rows={here.slice(0, 12).map((c) => ({ key: `${c.city}|${c.cc}`, value: c.value, label: c.city, sub: c.region || undefined }))}
          empty="No cities counted here yet." />
      </>
    );
  } else if (pagePath) {
    side = (
      <>
        <h3 className="an-globe__h ui">Countries</h3>
        {pageDetail
          ? <Bars rows={countryRows(pageDetail.countries, 15)} onPick={pick} empty="No readers counted on this page yet." />
          : sel.error && !sel.loading
            ? <p className="an-empty" role="alert">{sel.error}</p>
            : <p className="an-empty">Reading this page's numbers…</p>}
        {pageDetail && pageDetail.cities.length ? (
          <>
            <h4 className="an-globe__sub ui">Cities</h4>
            <Bars rows={pageDetail.cities.filter((c) => c.value > 0).slice(0, 12).map((c) => cityRow(c.key, c.value))} />
          </>
        ) : null}
      </>
    );
  } else {
    side = (
      <>
        <h3 className="an-globe__h ui">Countries</h3>
        <Bars rows={countryRows(countries, 15)} onPick={pick} empty="None yet." />
        <h4 className="an-globe__sub ui">Cities</h4>
        <Bars rows={cities.filter((c) => c.value > 0).slice(0, 12).map((c) => ({ key: `${c.city}|${c.cc}`, value: c.value, label: c.city, sub: countryName(c.cc) }))}
          empty="Counting starts when this page goes live." />
      </>
    );
  }

  // The table view lists what the globe draws, from the numbers themselves (it needs no centroids).
  const tableCities = pagePath
    ? (pageDetail?.cities ?? []).map((c) => { const r = cityRow(c.key, c.value); return { place: r.label ?? r.key, country: r.sub ?? '', value: c.value }; })
    : cities.filter((c) => !country || c.cc === country).map((c) => ({ place: c.region ? `${c.city}, ${c.region}` : c.city, country: countryName(c.cc), value: c.value }));
  const tableCountries = pagePath ? pageDetail?.countries ?? [] : countries.filter((c) => !country || c.key === country);

  let overlay: string | null = null;
  if (status === 'no-webgl') overlay = "This browser can't draw the globe. The list beside it has the same numbers.";
  else if (status === 'failed') overlay = "The globe didn't load. The list beside it has the same numbers.";
  else if (!hasReaders) overlay = 'No readers counted in these days yet.';
  else if (pagePath && pageDetail && centroids && !dots.length) overlay = 'No readers counted on this page yet.';

  const frame = ['an-globe__frame'];
  if (status === 'waiting' && !hasReaders) frame.push('is-empty');
  if (status === 'no-webgl' || status === 'failed') frame.push('is-flat');
  if (status === 'ready') frame.push('is-ready');
  return (
    <Panel id="globe" title="Where readers are"
      note={hasReaders ? 'Pick a dot or a country to narrow the page to it.' : undefined}>
      <div className="an-globe">
        <div className={frame.join(' ')}>
          <div ref={stage} className="an-globe__map" role="region"
            aria-label="Globe of where readers are; the list beside it has the same numbers" />
          {overlay ? <p className="an-globe__note an-empty" role={status === 'no-webgl' || status === 'failed' ? 'status' : undefined}>{overlay}</p> : null}
          {status === 'ready' && !overlay ? <DotKey /> : null}
        </div>
        <div className="an-globe__side">{side}</div>
      </div>
      <details className="an-tv">
        <summary className="ui">Table view</summary>
        <div className="an-tv__scroll">
          <table>
            <thead><tr><th scope="col" className="ui">Place</th><th scope="col" className="ui">Country</th><th scope="col" className="ui is-n">Views</th></tr></thead>
            <tbody>
              {tableCities.map((c, i) => (
                // Two cities can share a name and a country; the index keeps the keys apart.
                <tr key={`c|${i}|${c.place}|${c.country}`}><td>{c.place}</td><td>{c.country}</td><td className="is-n mono">{fmt(c.value)}</td></tr>
              ))}
              {tableCountries.map((c) => (
                <tr key={`k|${c.key}`}><td>Country total</td><td>{countryName(c.key)}</td><td className="is-n mono">{fmt(c.value)}</td></tr>
              ))}
              {!tableCities.length && !tableCountries.length ? <tr><td colSpan={3} className="an-empty">Nothing counted yet.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </details>
    </Panel>
  );
}
