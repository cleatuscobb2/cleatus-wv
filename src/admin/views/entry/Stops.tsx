/**
 * "Stops on the way": a layover, a change of train. Each is a place and how they got to it, and
 * each is a leg of its own on the trip's map; "How you got here" under them is then the last leg.
 *
 * A stop's position is a position like any other: every row is a <Where> of its own (../editor/where.ts),
 * so it is used only after this site's server has allowed it, and the save checks it again.
 * The boxes are uncontrolled, as they are there, and are asked what they hold when it is needed.
 *
 *   const stops = useStops({ initial: props.via, countries, onChange: refresh });
 *   <Stops stops={stops} wayList={wayList} />
 *   ...
 *   stops.now()                 // to compare with the file, and for the review
 *   stops.sent()                // for the save
 *   stops.busy(), stops.trouble() // the save waits for these
 */
import { useEffect, useRef, useState } from 'react';
import { VIA_MAX, isWay, type Via } from '../../../data/ways.ts';
import { Button, Field, Select, TextButton } from '../../ui/index.ts';
import { WHERE_WORDS, Where, townAt, useWhere, type Source, type WhereApi } from '../editor/index.ts';
import { stopTrouble } from '../entry-logic.ts';

export interface WayChoice { id: string; label: string; icon: string; hint: string }

/** The choices of a "how you got there" list. */
export const WayOptions = ({ wayList }: { wayList: readonly WayChoice[] }) => (
  <>
    <option value="">not said</option>
    {wayList.map((w) => <option key={w.id} value={w.id}>{`${w.icon} ${w.label}${w.hint ? ` (${w.hint})` : ''}`}</option>)}
  </>
);

interface Row { id: number; initial: Via | null }
/** A row on the page, to be asked what it holds. */
interface Held { where: WhereApi; by(): string }
interface Options { countries(): string[] | undefined; onChange(): void }

export interface StopsApi {
  rows: readonly Row[];
  add(): void;
  /** The stops that can be drawn, as the entry's file holds them. */
  now(): Via[];
  /** The same for a save: with where each new position came from. */
  sent(): (Via & { source?: Source })[];
  /** A position still being checked, or a name still being looked up. */
  busy(): boolean;
  /** What a stop still needs before it can be saved, or null. */
  trouble(): string | null;
  /** For `<Stops>` only. */
  readonly field: { hold(id: number, held: Held): () => void; remove(id: number): void; options(): Options };
}

export function useStops(options: Options & { initial: readonly Via[] }): StopsApi {
  const latest = useRef(options);
  latest.current = options;
  const [rows, setRows] = useState<Row[]>(() => options.initial.map((initial, id) => ({ id, initial })));
  // Read the moment it is changed, by what runs between a press and the next drawing.
  const live = useRef(rows);
  const nextId = useRef(rows.length);
  const held = useRef(new Map<number, Held>());
  const put = (next: Row[]) => { live.current = next; setRows(next); latest.current.onChange(); };

  const read = () => live.current.map(({ id, initial }) => {
    const h = held.current.get(id);
    // Before the row is on the page, it holds what the file came with.
    if (!h) return { name: initial?.name ?? '', pos: initial, by: initial?.by ?? '', source: null, busy: false };
    const busy = h.where.busy() || h.where.naming() > 0;
    return { name: h.where.field.name.current?.value.trim() ?? '', pos: h.where.pos(), by: h.by(), source: h.where.source(), busy };
  });
  const sent = () => read().flatMap(({ name, pos, by, source }) => (name && pos
    ? [{ name, lat: pos.lat, lng: pos.lng, ...(isWay(by) ? { by } : {}), ...(source ? { source } : {}) }] : []));

  return {
    rows,
    add: () => { if (live.current.length < VIA_MAX) put([...live.current, { id: nextId.current++, initial: null }]); },
    now: () => sent().map(({ source: _, ...stop }) => stop),
    sent,
    busy: () => read().some((s) => s.busy),
    trouble: () => stopTrouble(read().map((s) => ({ name: s.name, placed: s.pos != null, by: s.by }))),
    field: {
      hold: (id, h) => { held.current.set(id, h); return () => { held.current.delete(id); }; },
      remove: (id) => put(live.current.filter((r) => r.id !== id)),
      options: () => latest.current,
    },
  };
}

export function Stops({ stops, wayList }: { stops: StopsApi; wayList: readonly WayChoice[] }) {
  const more = useRef<HTMLButtonElement>(null);
  const { rows } = stops;
  // Once the row is gone, and the button can be pressed again, the keyboard goes to it.
  const removed = useRef(false);
  useEffect(() => { if (removed.current) { removed.current = false; more.current?.focus(); } }, [rows]);
  return (
    <>
      {rows.length ? (
        <ol className="ee-stops">
          {rows.map((row, i) => (
            <Stop key={row.id} n={i + 1} row={row} field={stops.field} wayList={wayList} onRemove={() => { removed.current = true; stops.field.remove(row.id); }} />
          ))}
        </ol>
      ) : null}
      <Button ref={more} onClick={stops.add} disabled={rows.length >= VIA_MAX}>{rows.length ? 'Add another stop' : 'Add a stop on the way'}</Button>
    </>
  );
}

function Stop({ n, row, field, wayList, onRemove }: {
  n: number; row: Row; field: StopsApi['field']; wayList: readonly WayChoice[]; onRemove(): void;
}) {
  const by = useRef<HTMLSelectElement>(null);
  const where = useWhere({
    initial: row.initial, words: WHERE_WORDS.picture, nameFollows: true, nameAt: townAt,
    countries: () => field.options().countries(), onChange: () => field.options().onChange(),
  });
  useEffect(() => {
    const letGo = field.hold(row.id, { where, by: () => by.current?.value ?? '' });
    // One just asked for: straight to its name.
    if (!row.initial) where.field.name.current?.focus();
    return letGo;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a row is held for as long as it is on the page
  }, []);
  return (
    <li>
      <Where where={where} legend={`Stop ${n} on the way`} placeholder="Place — e.g. Doha, Kunming" mapLink fresh>
        <Field label="How you got there" optional>
          <Select ref={by} autoComplete="off" defaultValue={row.initial?.by ?? ''} onChange={() => field.options().onChange()}><WayOptions wayList={wayList} /></Select>
        </Field>
        <TextButton onClick={onRemove}>Remove stop {n}</TextButton>
      </Where>
    </li>
  );
}
