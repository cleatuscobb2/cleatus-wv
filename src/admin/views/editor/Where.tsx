/**
 * The "Where" field of an editor: a place name, "Find on map", and (for entries) the
 * latitude and longitude box, "Use where I am now", "check it on a map" and "remove position".
 *
 * The rules are where.ts, and they are a safety rule: a position is used only after this
 * site's server has allowed it. This file is the boxes and nothing else. Both boxes are
 * uncontrolled (the rules write to them, as the old page script did), and the lat/long box is
 * listened to natively: it acts when it is left, which React's onChange does not tell apart.
 *
 *   const where = useWhere({
 *     initial: location, words: WHERE_WORDS.entry, nameFollows: true, latLng: true, device: true,
 *     nameAt: townAt, countries: () => tripCountries[trip], onChange: refresh,
 *   });
 *   <Where where={where} placeholder="Place — e.g. Concordia, Kyoto" mapLink hint="Puts the entry on the trip's map." />
 *   ...
 *   where.placeSent()            // for the save
 *   where.busy(), where.naming() // the save waits for these
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Button, TextButton, TextInput } from '../../ui/index.ts';
import { parseLatLng } from '../../../lib/latlng.ts';
import { refusal } from '../../position-client.ts';
import { searchPlaces } from '../../place-search.ts';
import {
  boxText, createWhere, firstView,
  type Found, type Place, type WhereController, type WhereView, type WhereWords,
} from './where.ts';

export interface UseWhereOptions {
  /** The place the file came with. */
  initial: Place | null;
  /** `WHERE_WORDS.entry` or `WHERE_WORDS.picture`. */
  words: WhereWords;
  /** Entries: true, a name this page filled in follows the position. Pictures: false, only an empty box is ever filled. */
  nameFollows: boolean;
  /** Pictures: the cursor goes back to the name box when a place is picked. */
  focusNameAfterPick?: boolean;
  /** The page has the latitude and longitude box. */
  latLng?: boolean;
  /** The page has "Use where I am now" (it sits beside the lat/long box, so it needs `latLng`). */
  device?: boolean;
  /** How an allowed position is named: `townAt` (./place-name.ts) for entries, `nameAt` (place-search.ts) for pictures. */
  nameAt(lat: number, lng: number): Promise<string | null>;
  /** The trip's countries right now, for the server's check. Asked each time a position is checked. */
  countries(): string[] | undefined;
  /** Something the page waits on, or would save, has changed: the page's `refresh()`. */
  onChange(): void;
}

/** What `useWhere` gives back: the rules (where.ts) to ask and to drive, and the handle `<Where>` draws from. */
export interface WhereApi extends WhereController {
  /** For `<Where>` only. */
  readonly field: {
    name: RefObject<HTMLInputElement | null>;
    latLng: RefObject<HTMLInputElement | null>;
    draw: { view(v: WhereView): void; found(f: Found): void };
    options(): UseWhereOptions;
  };
}

export function useWhere(options: UseWhereOptions): WhereApi {
  const latest = useRef(options);
  latest.current = options;
  const name = useRef<HTMLInputElement | null>(null);
  const latLng = useRef<HTMLInputElement | null>(null);
  const api = useRef<WhereApi | null>(null);
  if (!api.current) {
    const draw = { view: (_: WhereView) => {}, found: (_: Found) => {} };
    const first = options.initial?.name ?? '';
    const rules = createWhere({
      name: {
        get: () => name.current?.value ?? first, // before the box exists, it holds what the file came with
        set: (value) => { if (name.current) name.current.value = value; },
        focus: () => name.current?.focus(),
        maxLength: () => name.current?.maxLength ?? 80,
      },
      latLng: options.latLng ? {
        get: () => latLng.current?.value ?? '',
        set: (value) => { if (latLng.current) latLng.current.value = value; },
        focused: () => !!latLng.current && document.activeElement === latLng.current,
      } : undefined,
      refusal,
      countries: () => latest.current.countries(),
      search: searchPlaces,
      nameAt: (lat, lng) => latest.current.nameAt(lat, lng),
      geolocation: () => (typeof navigator !== 'undefined' && navigator.geolocation ? navigator.geolocation : undefined),
      show: (v) => draw.view(v),
      showFound: (f) => draw.found(f),
      changed: () => latest.current.onChange(),
    }, {
      initial: options.initial, words: options.words, nameFollows: options.nameFollows, focusNameAfterPick: options.focusNameAfterPick,
    });
    api.current = { ...rules, field: { name, latLng, draw, options: () => latest.current } };
  }
  return api.current;
}

const same = (a: WhereView, b: WhereView) =>
  a.at === b.at && a.text === b.text && a.bad === b.bad && a.canClear === b.canClear && a.mapHref === b.mapHref;

export function Where({ where, legend = 'Where', placeholder, mapLink, fresh, hint, children }: {
  where: WhereApi;
  legend?: ReactNode;
  /** The name box's example: "Place — e.g. Concordia, Kyoto". */
  placeholder: string;
  /** Offer "check it on a map" beside the position (entries). */
  mapLink?: boolean;
  /** One of a list that can grow and shrink: a browser bringing the page back must not put one's old name into another. */
  fresh?: boolean;
  /** The paragraph under the field. */
  hint?: ReactNode;
  /** More offers under the position line: the picture editor's "Use where this was taken". */
  children?: ReactNode;
}) {
  const { name, latLng, draw, options } = where.field;
  const o = options();
  const [view, setView] = useState<WhereView>(() => firstView(o.initial, o.words));
  const [found, setFound] = useState<Found>({ state: 'hidden' });
  const coords = useId();

  useEffect(() => {
    draw.view = (v) => setView((was) => (same(was, v) ? was : v));
    draw.found = setFound;
    where.show(); // the boxes may already hold something the browser kept from before a reload
    const nameEl = name.current;
    const ll = latLng.current;
    const onName = () => where.nameEdited();
    const onTyped = () => where.typed();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); ll?.blur(); } };
    let timers: ReturnType<typeof setTimeout>[] = [];
    // A pasted position is used at once: on a phone there is no Enter worth hunting for.
    const onPaste = () => { timers.push(setTimeout(() => { if (ll && parseLatLng(ll.value)) ll.blur(); })); };
    // Left without a change: show the position in force again (a photo may have set one meanwhile).
    const onBlur = () => { timers.push(setTimeout(() => where.show())); };
    nameEl?.addEventListener('input', onName);
    ll?.addEventListener('change', onTyped);
    ll?.addEventListener('keydown', onKey);
    ll?.addEventListener('paste', onPaste);
    ll?.addEventListener('blur', onBlur);
    return () => {
      draw.view = () => {};
      draw.found = () => {};
      for (const t of timers) clearTimeout(t);
      timers = [];
      nameEl?.removeEventListener('input', onName);
      ll?.removeEventListener('change', onTyped);
      ll?.removeEventListener('keydown', onKey);
      ll?.removeEventListener('paste', onPaste);
      ll?.removeEventListener('blur', onBlur);
    };
  }, [where, name, latLng, draw]);

  const initialPos = o.initial?.lat != null && o.initial?.lng != null ? { lat: o.initial.lat, lng: o.initial.lng } : null;
  return (
    <fieldset className="ad-fieldset ed-where">
      <legend className="ad-label">{legend}</legend>
      <div className="ed-where__row">
        <TextInput
          ref={name} defaultValue={o.initial?.name ?? ''} maxLength={80} placeholder={placeholder} aria-label="Place name"
          autoComplete={fresh ? 'off' : undefined}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void where.find(); } }}
        />
        <Button onClick={() => void where.find()}>Find on map</Button>
      </div>
      <ul className="ed-found" hidden={found.state === 'hidden'}>
        {found.state === 'searching' ? <li>Searching…</li> : null}
        {found.state === 'none' ? <li>Nothing found — try a bigger nearby place.</li> : null}
        {found.state === 'failed' ? <li>{o.words.searchFailed}</li> : null}
        {found.state === 'hits' ? found.hits.map((h, i) => (
          <li key={`${i}:${h.lat},${h.lng}`}>
            <button type="button" onClick={() => where.pick(h)}><b>{h.name}</b> <span>{h.label}</span></button>
          </li>
        )) : null}
      </ul>
      {o.latLng ? (
        <div className="ed-where__row">
          <TextInput
            ref={latLng} className="ed-where__ll" defaultValue={boxText(initialPos)} inputMode="text" autoComplete="off" autoCapitalize="off"
            spellCheck={false} maxLength={4000} placeholder="Latitude, longitude — e.g. 21.0285, 105.8542"
            aria-label="Latitude and longitude" aria-describedby={coords}
          />
          {o.device ? <Button onClick={() => where.here()}>Use where I am now</Button> : null}
        </div>
      ) : null}
      <p className="ed-where__coords">
        <span id={coords} role="status" className={view.bad ? 'ed-where__say is-bad' : 'ed-where__say'}>
          {view.at ? <>📍 <span className="mono">{view.at}</span> — {view.text}</> : view.text}
        </span>
        {mapLink && view.mapHref ? <a href={view.mapHref} target="_blank" rel="noopener noreferrer">check it on a map</a> : null}
        {view.canClear ? <TextButton onClick={() => where.drop()}>remove position</TextButton> : null}
      </p>
      {children}
      {hint ? <p className="ad-hint">{hint}</p> : null}
    </fieldset>
  );
}
