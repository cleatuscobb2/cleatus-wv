/**
 * /admin/trips/<id> — one trip's summary, names, dates, countries, "start here", hero, and the
 * pictures for its reel: both picked from every photograph in the trip.
 *
 * Nothing is saved until the review is confirmed. The review lists exactly what will change,
 * and the whole edit is one commit. What the boxes add up to is worked out in trip-form.ts;
 * the grammar check, the review and the bar that saves are the editors' shared parts (./editor).
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AdminError, Badge, Button, Check, Field, LinkButton, Page, Panel, Rows, Select, TextArea, TextInput, adminPost, reasonOf } from '../ui/index.ts';
import {
  EditorFoot, GrammarAbout, GrammarButton, GrammarList, GrammarStatus, ReviewDialog, useGrammar, useKeptTyping, useLeaveWarning,
} from './editor/index.ts';
import type { Change } from './editor/index.ts';
import { Thumb } from './editor/Thumb.tsx';
import { LIMITS, type ReelMedia } from '../reel.ts';
import { Ticks } from './reel/Picker.tsx';
import {
  CONFLICT, NO_HERO, changes, current, dayLine, photoKey, pickedHero, reelLine, rewritten, savedNote, startBoxes, startPick, toSend, unsavedLine,
} from './trip-form.ts';
import type { Boxes, PhotoGroup, State } from './trip-form.ts';

export interface TripEntry {
  slug: string;
  title: string;
  /** The entry's day, as the file has it: 2026-12-23. */
  date: string;
  /** The same day written out: 23 Dec 2026. */
  day: string;
  draft: boolean;
  /** Every photograph the entry shows, in order. `show` is false for a format browsers can't draw. */
  photos: { src: string; show: boolean }[];
}

export interface TripEditorProps {
  /** Signed in on the live site, where saving is publishing. */
  hosted: boolean;
  /** Whether the grammar check has Claude to read the words; without it, LanguageTool alone. */
  claude: boolean;
  id: string;
  /** The trip file's version when the page was made; the server refuses a save made over a newer one. */
  version: string;
  /** Every country the map knows, in the order the "Add a country" list shows them. */
  countries: { code: string; name: string }[];
  /** A trip longer than this is probably dated by when its posts went up. */
  suspiciousDays: number;
  /** What is still waiting for one of them, in words. */
  todo: string[];
  /** The trip as the file has it. */
  initial: State;
  /** The trip's entries, oldest first. */
  entries: TripEntry[];
  /** Everything a reel of the trip can be made from; null when the site couldn't look just now. */
  media: ReelMedia[] | null;
  /** The pictures in the reel the trip has; empty when it has none. */
  inReel: string[];
}

type Typed = Omit<Boxes, 'hero'>;
/** What the foot says about the last save. `bad` is a save that failed after its review was closed. */
type Note = { text: string; bad?: boolean };

/** The summary box's id: useKeptTyping finds the box by it before React has a ref to give. */
const SUMMARY_BOX = 'te-summary-box';

const count = (n: number, one: string, many: string) => <><span className="mono">{n}</span> {n === 1 ? one : many}</>;
const fileOf = (src: string) => src.split('/').pop() ?? '';
const formatOf = (src: string) => (src.split('.').pop() ?? '').toUpperCase();

/**
 * Every photograph in the trip, as one group of radios. Kept apart from the form so that typing
 * in a box doesn't draw several hundred pictures again.
 */
const HeroPicker = memo(function HeroPicker({ groups, pick, onPick }: {
  groups: PhotoGroup[];
  /** The chosen radio; null when none is (see trip-form.ts). */
  pick: string | null;
  onPick(pick: string): void;
}) {
  const radios = useRef(new Map<string, HTMLInputElement>());
  const hold = (key: string) => (radio: HTMLInputElement | null) => {
    if (radio) radios.current.set(key, radio); else radios.current.delete(key);
  };
  // A photograph tapped before the page's script arrived is chosen on screen: take it.
  useEffect(() => {
    for (const [key, radio] of radios.current) if (radio.checked) { onPick(key); break; }
  }, [onPick]);

  return (
    <fieldset className="ad-fieldset te-heroes">
      <legend className="ad-sr">Choose one</legend>
      <label className="ad-check te-nohero">
        <input type="radio" name="hero" value="" ref={hold(NO_HERO)} checked={pick === NO_HERO} onChange={() => onPick(NO_HERO)} />
        <span>No hero</span>
      </label>
      {groups.map((g, i) => (
        <div className="te-entry" key={g.slug}>
          <p className="te-entry__h">{g.title} <span className="mono">{g.date}</span></p>
          <div className="te-photos">
            {g.photos.map((p, j) => {
              const key = photoKey(i, j);
              return p.show ? (
                <label className="te-photo" key={key}>
                  <input
                    type="radio" name="hero" value={p.src} aria-label={`${g.title}: ${fileOf(p.src)}`}
                    ref={hold(key)} checked={pick === key} onChange={() => onPick(key)}
                  />
                  <img src={p.src} alt="" loading="lazy" decoding="async" />
                </label>
              ) : (
                <span className="te-photo te-photo--off" key={key} title="This format doesn't show in most browsers">
                  <span className="mono">{formatOf(p.src)}</span>
                  <span>can't show</span>
                </span>
              );
            })}
          </div>
        </div>
      ))}
      {groups.length === 0 ? <p className="ad-empty">This trip has no photographs.</p> : null}
    </fieldset>
  );
});

export default function TripEditor({
  hosted, claude, id, version: firstVersion, countries: allCountries, suspiciousDays, todo, initial, entries, media, inReel,
}: TripEditorProps) {
  const saveLabel = hosted ? 'Review & publish' : 'Review & save';
  const names = useMemo(() => Object.fromEntries(allCountries.map((c) => [c.code, c.name])), [allCountries]);
  const groups = useMemo<PhotoGroup[]>(() => entries.filter((e) => e.photos.length > 0), [entries]);
  // Newest first, as on /admin/entries.
  const newestFirst = useMemo(() => [...entries].reverse(), [entries]);
  const photoCount = entries.reduce((n, e) => n + e.photos.length, 0);

  /** The trip as last saved: what a change is measured against. */
  const [orig, setOrig] = useState(initial);
  /** The file's version. A save here moves it on from the one the page came with. */
  const version = useRef(firstVersion);
  const [boxes, setBoxes] = useState<Typed>(() => startBoxes(initial, entries, inReel));
  const [pick, setPick] = useState(() => startPick(initial.hero, groups));
  const change = (part: Partial<Typed>) => setBoxes((b) => ({ ...b, ...part }));

  const [choosing, setChoosing] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const reviewOpen = useRef(false);
  /** What the review lists: worked out when it opens. */
  const [listed, setListed] = useState<Change[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const committing = useRef(false);
  const [note, setNote] = useState<Note>({ text: '' });

  // The summary and the title are the grammar check's boxes. It reads and rewrites them itself,
  // so they are not driven from here: each starts from its saved text and reports what it holds.
  // A fix changes a box and fires `input` on it, which the box's own handler hears as typing.
  const summaryBox = useRef<HTMLTextAreaElement>(null);
  const titleBox = useRef<HTMLInputElement>(null);
  // As it arrives, React puts a textarea's saved text back into the box: this keeps what was typed
  // in those first moments, and the effect below then reads the box like any other.
  const keptSummary = useKeptTyping(summaryBox, SUMMARY_BOX);
  const gr = useGrammar({
    targets: () => [{ id: 'summary', label: 'Summary', el: summaryBox.current! }, { id: 'title', label: 'Title', el: titleBox.current! }],
    storageKey: `trips/${id}`,
  });
  // The rest are read once, when the script arrives.
  const needsBox = useRef<HTMLInputElement>(null);
  const shortBox = useRef<HTMLInputElement>(null);
  const startBox = useRef<HTMLInputElement>(null);
  const endBox = useRef<HTMLInputElement>(null);
  const addBox = useRef<HTMLSelectElement>(null);
  const regionsBox = useRef<HTMLInputElement>(null);
  const startHereBox = useRef<HTMLSelectElement>(null);

  // Once, on arrival: whatever was typed or chosen before the script came is on screen already,
  // so start from the boxes themselves. (The hero picker does the same for its radios.)
  useEffect(() => {
    const added = addBox.current?.value;
    setBoxes((b) => ({
      title: titleBox.current?.value ?? b.title,
      shortTitle: shortBox.current?.value ?? b.shortTitle,
      dateStart: startBox.current?.value ?? b.dateStart,
      dateEnd: endBox.current?.value ?? b.dateEnd,
      countries: added && !b.countries.includes(added) ? [...b.countries, added] : b.countries,
      regions: regionsBox.current?.value ?? b.regions,
      summary: summaryBox.current?.value ?? b.summary,
      needs: needsBox.current?.checked ?? b.needs,
      startHere: startHereBox.current?.value ?? b.startHere,
      reelPhotos: b.reelPhotos,
    }));
  }, []);

  const cur = current({ ...boxes, hero: pickedHero(pick, groups) }, orig, inReel);
  const diff = changes(orig, cur, names, entries, inReel);
  /** Nothing about the pictures for the reel is waiting to be saved. */
  const ticksSaved = JSON.stringify(cur.reelPhotos) === JSON.stringify(orig.reelPhotos);
  const unsaved = diff.length > 0;
  const days = dayLine(cur.dateStart, cur.dateEnd, suspiciousDays);

  useLeaveWarning(() => unsaved);

  function typedSummary(text: string) {
    // Writing over the placeholder is the strongest sign that it has been replaced. The tick can be put back by hand.
    change(rewritten(text, orig.summary) ? { summary: text, needs: false } : { summary: text });
  }
  function addCountry(code: string) {
    if (code) setBoxes((b) => (b.countries.includes(code) ? b : { ...b, countries: [...b.countries, code] }));
  }
  const dropCountry = (code: string) => setBoxes((b) => ({ ...b, countries: b.countries.filter((c) => c !== code) }));

  const showReview = (open: boolean) => { reviewOpen.current = open; setReviewing(open); };
  function review() {
    setListed(diff.map((c) => ({ label: c.label, was: c.from, now: c.to })));
    setError('');
    showReview(true);
  }

  async function save() {
    const edit = cur;
    // Escape closes the review even while a save is on its way; its failure is then said on the page.
    const fail = (text: string) => { if (reviewOpen.current) setError(text); else setNote({ text, bad: true }); };
    // One save at a time, whatever the button looks like at the moment it is pressed.
    if (committing.current) return;
    committing.current = true;
    setSaving(true);
    setError('');
    try {
      const out = await adminPost<{ commit?: string | null; versions?: Record<string, string> }>(
        '/api/admin/trip', { id, version: version.current, edit: toSend(orig, edit) },
      );
      const next = out.versions?.[`src/content/trips/${id}.mdx`];
      if (next) version.current = next;
      setOrig(edit);
      showReview(false);
      setNote({ text: savedNote(hosted, out.commit) });
    } catch (e) {
      fail(e instanceof AdminError && e.status === 409 ? CONFLICT : `Nothing was saved: ${reasonOf(e)}`);
    } finally {
      committing.current = false;
      setSaving(false);
    }
  }

  return (
    <Page title={initial.title} back={<a href="/admin/trips">All trips</a>}>
      <p className="te-facts readout">
        <span><a href={`/${id}/`} target="_blank" rel="noopener">See the trip page</a></span>
        <span>{count(entries.length, 'entry', 'entries')}</span>
        <span>{count(photoCount, 'photograph', 'photographs')}</span>
      </p>

      {todo.length > 0 ? <ul className="ad-todo">{todo.map((x) => <li key={x}>{x}</li>)}</ul> : null}

      {entries.length > 0 ? (
        <Panel>
          {/* A long trip starts folded, so the form stays in reach. */}
          <details open={entries.length <= 6}>
            <summary className="te-sum">
              <span className="ui">Entries in this trip</span> <span className="ad-panel__count mono">{entries.length}</span>{' '}
              <span className="te-sum__hint">Open one to change its words or photos</span>
            </summary>
            <Rows items={newestFirst.map((e) => ({
              key: e.slug,
              href: `/admin/entry/${id}/${e.slug}`,
              title: <>{e.title}{e.draft ? <> <Badge tone="warn">Draft</Badge></> : null}</>,
              sub: <span className="mono">{e.day}</span>,
              end: 'Edit',
            }))} />
          </details>
        </Panel>
      ) : null}

      <Panel title="Trip reel" note="A short moving opener for the top of the trip’s page, made from its own photos and videos.">
        {media && media.length < LIMITS.shots.min ? (
          <p className="te-reel__line">
            A reel needs at least {LIMITS.shots.min} photos or videos, and this trip has {media.length || 'none'}. Add some to one of its entries, or as pictures with this trip chosen.
          </p>
        ) : null}
        {media && media.length >= LIMITS.shots.min ? (
          <>
            {boxes.reelPhotos.length ? (
              <ul className="te-reel" aria-label="Chosen for the reel">
                {boxes.reelPhotos.map((src) => <li key={src}><Thumb src={src} /></li>)}
              </ul>
            ) : null}
            <p className="te-reel__line" role="status">
              {reelLine({ chosen: boxes.reelPhotos, inReel, least: LIMITS.shots.min, button: saveLabel, saved: ticksSaved })}
            </p>
          </>
        ) : null}
        <div className="ad-row">
          {media && media.length >= LIMITS.shots.min ? <Button onClick={() => setChoosing(true)}>Choose the pictures</Button> : null}
          {/* Not while ticks are unsaved: the reel would open without them, and an iPhone leaves a page without asking. */}
          {ticksSaved ? <LinkButton href={`/admin/trips/${id}/reel`}>Open the trip reel</LinkButton> : <Button disabled>Open the trip reel</Button>}
        </div>
      </Panel>

      {/* Nothing here is sent by the browser: a form so that a reload starts from the saved trip, not from old typing. */}
      <form className="te-form" noValidate autoComplete="off" onSubmit={(e) => e.preventDefault()}>
        <Panel
          id="te-summary" title="Summary"
          note="Two sentences in your own voice. It sits under the trip's title on its page and on the trips list."
        >
          {initial.summaryNeedsReview && orig.summaryNeedsReview
            ? <p className="te-flag">This is the placeholder the import wrote — replace it.</p>
            : null}
          <TextArea
            ref={summaryBox} id={SUMMARY_BOX} name="summary" rows={4} maxLength={600} aria-labelledby="te-summary-h" aria-describedby="te-count"
            defaultValue={keptSummary ?? initial.summary} onInput={(e) => typedSummary(e.currentTarget.value)}
          />
          <div className="te-row">
            <Check ref={needsBox} label="Still a placeholder" checked={boxes.needs} onChange={(e) => change({ needs: e.target.checked })} />
            <span className="mono te-count" id="te-count">{cur.summary.length} / 600</span>
          </div>
          <div className="te-grammar">
            <GrammarButton grammar={gr} />
            <GrammarStatus grammar={gr} />
            <GrammarList grammar={gr} />
            <GrammarAbout claude={claude}>
              Looks over the summary and the title. It only suggests: nothing changes unless you tap a fix, and nothing is saved until you save.
            </GrammarAbout>
          </div>
        </Panel>

        <Panel title="Names">
          <div className="te-grid">
            <Field label="Title">
              <TextInput ref={titleBox} maxLength={120} required defaultValue={initial.title} onInput={(e) => change({ title: e.currentTarget.value })} />
            </Field>
            <Field label={<>Short title <em>(cards, map, timeline)</em></>}>
              <TextInput ref={shortBox} maxLength={40} required value={boxes.shortTitle} onChange={(e) => change({ shortTitle: e.target.value })} />
            </Field>
          </div>
        </Panel>

        <Panel title="When" note="The days you were actually travelling — not when the posts went up.">
          <div className="te-grid te-grid--dates">
            <Field label="First day">
              <TextInput ref={startBox} type="date" required value={boxes.dateStart} onChange={(e) => change({ dateStart: e.target.value })} />
            </Field>
            <Field label="Last day">
              <TextInput ref={endBox} type="date" required value={boxes.dateEnd} onChange={(e) => change({ dateEnd: e.target.value })} />
            </Field>
          </div>
          <p className={days.tone ? `te-days is-${days.tone}` : 'te-days'} aria-live="polite">{days.text}</p>
        </Panel>

        <Panel title="Where">
          <div className="te-stack">
            <div className="ad-field">
              <span className="ad-label" id="te-countries-l">Countries</span>
              <ul className="te-chips" aria-labelledby="te-countries-l">
                {boxes.countries.map((code) => {
                  const name = names[code] ?? code;
                  return (
                    <li className="te-chip" key={code}>
                      <span>{name}</span>
                      <button type="button" aria-label={`Remove ${name}`} onClick={() => dropCountry(code)}>×</button>
                    </li>
                  );
                })}
              </ul>
              {/* Always shows "Add a country…": a pick becomes a chip, and the list goes back to its first line. */}
              <Select ref={addBox} className="te-add" aria-label="Add a country" value="" onChange={(e) => addCountry(e.target.value)}>
                <option value="">Add a country…</option>
                {allCountries.map((c) => <option key={c.code} value={c.code} disabled={boxes.countries.includes(c.code)}>{c.name}</option>)}
              </Select>
            </div>
            <Field label={<>Regions <em>(comma between each)</em></>}>
              <TextInput ref={regionsBox} value={boxes.regions} onChange={(e) => change({ regions: e.target.value })} />
            </Field>
          </div>
        </Panel>

        <Panel id="te-start" title="Start here" note="The one entry to read if someone only reads one.">
          <Select
            ref={startHereBox} className="te-select" aria-labelledby="te-start-h"
            value={boxes.startHere} onChange={(e) => change({ startHere: e.target.value })}
          >
            <option value="">(none)</option>
            {entries.map((e) => <option key={e.slug} value={e.slug}>{e.date} — {e.title}</option>)}
          </Select>
        </Panel>

        <Panel title="Hero photograph" note="The picture that carries the trip — top of its page and on the trips list.">
          <HeroPicker groups={groups} pick={pick} onPick={setPick} />
        </Panel>
      </form>

      <EditorFoot line={unsavedLine(diff.length)} note={note.bad ? <span className="ad-bad">{note.text}</span> : note.text}>
        <Button variant="primary" disabled={!unsaved} onClick={review}>{saveLabel}</Button>
      </EditorFoot>

      <Ticks
        open={choosing} media={media ?? []} chosen={boxes.reelPhotos}
        note={entries.some((e) => e.draft && e.photos.length) ? 'Photos in a draft are here once it is published.' : undefined}
        onChange={(reelPhotos) => change({ reelPhotos })} onDone={() => setChoosing(false)}
      />

      <ReviewDialog
        open={reviewing}
        onClose={() => showReview(false)}
        title={`Save changes to ${initial.shortTitle}`}
        changes={listed}
        error={error}
        busy={saving}
        commitLabel={hosted ? 'Publish' : 'Save as one commit'}
        onCommit={save}
      />
    </Page>
  );
}
