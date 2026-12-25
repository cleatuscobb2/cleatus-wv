// /admin/places — paste a list of places, tick the right matches, and save them all to the map at once.
import { useEffect, useReducer, useRef, useState } from 'react';
import { AdminError, Button, Check, Empty, Page, Panel, Select, Status, TextArea, TextInput, adminPost, reasonOf } from '../ui/index.ts';
import { ccOf, foundFor, inOrder, nearby, next, pending, searchLine, searchable, startWork, work } from './places-list.ts';
import type { Act, Found, FromEntry, Hand, Names } from './places-list.ts';

const EXAMPLE = 'Prague, Czech Republic 1988\nKyoto, Japan 2023-01\nLuang Prabang 2007 — the night market\nCozumel, Mexico (dive)';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A box left empty means no value at all. */
const typed = (s: string) => s.trim() || undefined;

export default function Places({ hosted, version, hand: saved, fromEntries, known, names }: {
  hosted: boolean;
  /** The file's version when the page was made; the server refuses a save made over a newer one. */
  version: string | null;
  hand: Hand[];
  fromEntries: FromEntry[];
  /** Countries in the travel log or on a trip: a place anywhere else gets a warning. */
  known: string[];
  names: Names;
}) {
  const [state, act] = useReducer(work, saved, startWork);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [finding, setFinding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  /** The work a successful save sent: leaving with exactly that loses nothing. */
  const sent = useRef<unknown>(null);

  const plan = pending(state, saved);
  const hand = state.hand.map((k) => k.it);

  useEffect(() => {
    // Anything typed before the script arrived, or put back by the browser.
    if (box.current?.value) setText(box.current.value);
    setReady(true);
    const savedAs = new URLSearchParams(location.search).get('saved');
    if (savedAs === null) return;
    setStatus(!savedAs
      ? 'Nothing needed saving.'
      : hosted ? `Published as ${savedAs}. The map updates in a minute or two.` : `Saved on this laptop as ${savedAs}.`);
    history.replaceState(null, '', '/admin/places');
  }, []);

  // Asked about whenever leaving would lose something: also while a year still needs fixing, or a search is running.
  const unsaved = plan.dirty;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (sent.current === state) return;
      e.preventDefault();
      e.returnValue = '';
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [unsaved, state]);

  async function find() {
    if (finding) return;
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) { box.current?.focus(); return; }
    setFinding(true);
    const fresh: Found[] = [];
    // Decided for every line before the first request: a position pasted over two lines is searched for by neither.
    const ok = searchable(lines);
    // Nominatim's usage policy: about one search a second, started by a person.
    for (let i = 0; i < lines.length; i++) {
      setStatus(`Finding ${i + 1} of ${lines.length}…`);
      fresh.push(foundFor(lines[i], ok[i] ? await searchLine(lines[i], names) : []));
      if (ok[i] && i < lines.length - 1) await wait(1100);
    }
    act({ do: 'found', fresh, fromEntries });
    setStatus(`Found ${fresh.filter((r) => r.hits.length).length} of ${lines.length}. Untick any you don't want, then save.`);
    setText(fresh.filter((r) => !r.hits.length).map((r) => r.line).join('\n'));
    setFinding(false);
  }

  async function save() {
    setSaving(true);
    setError('');
    try {
      const out = await adminPost<{ commit?: string | null }>('/api/admin/places', { version, places: next(state) });
      sent.current = state;
      // Reload to pick up the ids and order the server gave them.
      location.href = `/admin/places?saved=${encodeURIComponent(out.commit ?? '')}`;
    } catch (e) {
      setError(e instanceof AdminError && e.status === 409
        ? 'Nothing was saved: the list changed since this page loaded. Copy your new places, reload, and paste them again.'
        : `Nothing was saved: ${reasonOf(e)}`);
      setSaving(false); // after a save that worked the button stays off: the page is on its way to reloading
    }
  }

  return (
    <Page
      narrow
      title="Map places"
      lede={<>
        Every city and place on the <a href="/map/" target="_blank" rel="noopener">map</a>. Places your entries
        are pinned to are there already. Add the rest here: the towns you passed through and never wrote
        about, and the trips from before the blog.
      </>}
    >
      <div className="mp-work">
        <Panel
          id="mp-add"
          title="Add places"
          note={<>
            One place per line. Add a year (or year-month) at the end if you know it, a note after a dash,
            and <code>(dive)</code> for a dive site — it gets a dive marker on the map.
          </>}
        >
          <TextArea
            ref={box} rows={7} spellCheck={false} aria-labelledby="mp-add-h" placeholder={EXAMPLE}
            value={text} onChange={(e) => setText(e.target.value)}
          />
          <div className="ad-row mp-find">
            <Button onClick={find} disabled={finding}>Find them</Button>
            <Status>{status}</Status>
          </div>
          {state.rows.length ? (
            <ul className="mp-found">
              {state.rows.map(({ key, it }) => (
                <FoundRow key={key} id={key} row={it} act={act} names={names} known={known} fromEntries={fromEntries} hand={hand} />
              ))}
            </ul>
          ) : null}
        </Panel>

        <Panel
          id="mp-hand" title="Places you've added" count={state.hand.length}
          note="Shown on the map as a yellow dot: been there, nothing written from it yet."
        >
          {state.hand.length ? (
            <ul className="mp-list">
              {inOrder(state.hand, names).map(({ key, it }) => <HandRow key={key} id={key} place={it} act={act} names={names} ready={ready} />)}
            </ul>
          ) : <Empty>None yet.</Empty>}
        </Panel>

        <div className="mp-save">
          <p className={plan.bad ? 'mp-pending is-bad' : 'mp-pending'}>{plan.text}</p>
          <p className="mp-error" role="alert">{error}</p>
          <Button variant="primary" onClick={save} disabled={!plan.canSave || saving}>{hosted ? 'Publish' : 'Save as one commit'}</Button>
        </div>
      </div>

      <Panel>
        <details>
          <summary className="mp-sum">
            <span className="ui">Already on the map from your entries</span> <span className="ad-panel__count mono">{fromEntries.length}</span>
          </summary>
          <p className="ad-note">These come from each entry's "Where" — change one in that entry.</p>
          <ul className="mp-entries">
            {fromEntries.map((p) => p.name).sort((a, b) => a.localeCompare(b, 'en')).map((name, i) => <li key={i}>{name}</li>)}
          </ul>
        </details>
      </Panel>
    </Page>
  );
}

/** A pasted line: what it matched, to tick, rename or swap for another match. */
function FoundRow({ id, row, act, names, known, fromEntries, hand }: {
  id: number; row: Found; act(a: Act): void; names: Names; known: string[]; fromEntries: FromEntry[]; hand: Hand[];
}) {
  const drop = <button type="button" className="mp-x" aria-label="Remove" onClick={() => act({ do: 'dropRow', key: id })}>×</button>;
  if (!row.hits.length) {
    return <li className="mp-miss"><span><span className="ui">Not found:</span> {row.line}</span>{drop}</li>;
  }
  const h = row.hits[row.pick];
  const cc = ccOf(h);
  const warnings = [
    nearby(Number(h.lat), Number(h.lon), fromEntries, hand),
    known.includes(cc) ? '' : `${names[cc] ?? cc} isn't in your travel log yet`,
  ].filter(Boolean);
  return (
    <li className={row.keep ? 'mp-r' : 'mp-r is-off'}>
      <label className="mp-r__keep">
        <input type="checkbox" checked={row.keep} aria-label={`Add ${row.name}`} onChange={(e) => act({ do: 'row', key: id, set: { keep: e.target.checked } })} />
      </label>
      <div className="mp-r__main">
        <TextInput className="mp-r__name" value={row.name} aria-label="Name on the map" onChange={(e) => act({ do: 'row', key: id, set: { name: e.target.value } })} />
        {row.hits.length > 1 ? (
          <Select value={row.pick} aria-label="Which one" onChange={(e) => act({ do: 'pick', key: id, pick: Number(e.target.value) })}>
            {row.hits.map((x, j) => <option key={j} value={j}>{x.display_name}</option>)}
          </Select>
        ) : <span className="mp-r__where">{h.display_name}</span>}
        {warnings.map((w) => <span key={w} className="mp-r__warn">{w}</span>)}
      </div>
      <div className="mp-r__side">
        <When value={row.when} set={(when) => act({ do: 'row', key: id, set: { when } })} />
        <Dived on={row.dived} set={(dived) => act({ do: 'row', key: id, set: { dived } })} />
      </div>
      {drop}
    </li>
  );
}

/** A place already in the file. Until the page's script is running (`ready`) its boxes can't be changed, so nothing typed goes unseen. */
function HandRow({ id, place, act, names, ready }: { id: number; place: Hand; act(a: Act): void; names: Names; ready: boolean }) {
  return (
    <li className="mp-h">
      <span className="mp-h__name">{place.name}</span>
      <span className="mp-h__cc">{names[place.country] ?? place.country}</span>
      <When value={place.when} readOnly={!ready} set={(when) => act({ do: 'hand', key: id, set: { when } })} />
      <TextInput
        className="mp-h__note" defaultValue={place.note ?? ''} placeholder="Note (optional)" aria-label="Note" autoComplete="off" readOnly={!ready}
        onChange={(e) => act({ do: 'hand', key: id, set: { note: typed(e.target.value) } })}
      />
      <Dived on={place.dived} disabled={!ready} set={(dived) => act({ do: 'hand', key: id, set: { dived } })} />
      <button type="button" className="mp-x" aria-label={`Remove ${place.name}`} onClick={() => act({ do: 'dropHand', key: id })}>×</button>
    </li>
  );
}

// The box keeps what is being typed; the list holds it trimmed. So it starts from a value and is not driven by one.
function When({ value, set, readOnly }: { value?: string; set(when: string | undefined): void; readOnly?: boolean }) {
  return (
    <TextInput
      className="mp-when mono" defaultValue={value ?? ''} placeholder="YYYY" aria-label="When" autoComplete="off" readOnly={readOnly}
      onChange={(e) => set(typed(e.target.value))}
    />
  );
}

function Dived({ on, set, disabled }: { on?: boolean; set(dived: true | undefined): void; disabled?: boolean }) {
  return <Check className="mp-dive" label="🤿 dived" checked={!!on} disabled={disabled} onChange={(e) => set(e.target.checked || undefined)} />;
}
