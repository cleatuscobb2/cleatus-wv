/**
 * /admin/trips/<id>/reel: a trip's reel, made on a phone or a laptop from the trip's own photos
 * and videos (docs/superpowers/specs/2026-12-30-trip-reel-design.md).
 *
 * A new one is there and playing when the page opens (`suggest`); everything after that is a
 * change to one plan. What a change makes of the plan, and what stands in the way of a save, is
 * reel-form.ts; the drawing is stage.ts, looks.ts and make.ts; a save is publish.ts, and send.ts.
 *
 * Nothing chosen is lost. The plan is put by in this browser as it changes, so a phone that drops
 * the page, or a tab that is closed, brings it back; finished cuts are kept until they are published, or the plan changes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LIMITS, flightInto, timeline, type Flight, type Join, type ReelMedia, type ReelPlan, type Shape, type Shot } from '../../reel.ts';
import { Button, Dialog, Field, LinkButton, Page, Panel, Status, TextButton, TextInput } from '../../ui/index.ts';
import { stayAwake } from '../editor/awake.ts';
import { EditorFoot, useLeaveWarning } from '../editor/index.ts';
import { Thumb } from '../editor/Thumb.tsx';
import { draftsFor } from './drafts.ts';
import { Filters } from './Filters.tsx';
import { Picker, Ticks } from './Picker.tsx';
import { ask, failureOf, nothingKept, publish, publishedNote, removedNote, type Kept } from './publish.ts';
import {
  addShot, canAdd, canRemove, changeShot, draftText, flownPart, footLine, grounded, lookLabel, madeFrom, mediaOf, moveShot, pickedMedia, planKey, playable, problems, putBackShot, readDraft,
  removeShot, repick, reviewChanges, same, settle, stillAt, suggest, swapShot, wholeSecs, type Taken,
} from './reel-form.ts';
import { Saving, type Phase } from './Saving.tsx';
import { Screen, type Run } from './Screen.tsx';
import { ShotPanel } from './ShotPanel.tsx';

export interface ReelTrip {
  id: string;
  title: string;
  short: string;
  hero: string | null;
  /** The pictures chosen for its next reel on the trip's own page. */
  picked: string[];
}

export interface ReelEditorProps {
  /** Signed in on the live site, where saving is publishing. */
  hosted: boolean;
  trip: ReelTrip;
  /** Every photo and video a shot can be made from. */
  media: ReelMedia[];
  /** The AI flights there are between two of its photos. */
  flights: Flight[];
  /** The plan of the reel on the site; null when there is none, or its file can't be read. */
  saved: ReelPlan | null;
  /** The file's version when the page was made; null when there is no file. The server refuses a save made over a newer one. */
  version: string | null;
}

const heading = (trip: ReelTrip) => ({ title: 'Trip reel', back: <a href={`/admin/trips/${trip.id}`}>{trip.short}</a> });

/** A trip without the photos for one: what to do about it. No script goes with this. */
export function NoReel({ trip, count }: { trip: ReelTrip; count: number }) {
  return (
    <div className="re-page">
      <Page {...heading(trip)} narrow>
        <Panel title={count ? 'Not enough photos yet' : 'No photos yet'}>
          <p className="re-none">
            A reel is made from a trip’s own photos and videos, and needs at least {LIMITS.shots.min}. This trip has {count || 'none'}.
            Add some to one of its entries, or as pictures with this trip chosen, then come back here.
          </p>
          <div className="ad-row">
            <LinkButton href={`/admin/trips/${trip.id}`}>See the trip’s entries</LinkButton>
            <LinkButton href="/admin/pictures/new">Add a picture</LinkButton>
          </div>
        </Panel>
      </Page>
    </div>
  );
}

export default function ReelEditor({ hosted, trip, media, flights, saved, version: firstVersion }: ReelEditorProps) {
  /** The plan as the site has it; null when it has none. */
  const [orig, setOrig] = useState(saved);
  const version = useRef(firstVersion);
  /** The version this plan was begun from: an older one, when it was put by before somebody else's save. */
  const base = useRef(firstVersion);
  /** The reel the page opened with: until it is changed there is nothing to lose. */
  const first = useRef<ReelPlan | null>(null);
  /** Pictures were chosen for it on the trip's page, and enough for a reel. */
  const [enough] = useState(() => pickedMedia(media, trip.picked).length > 0);
  /** And they aren't the ones it has: it opens made of those. */
  const [fromPicked] = useState(() => enough && (!saved || repick(saved, media, trip.picked) !== saved));
  /** The plan being worked on was begun from them, so they have been used once it is published. */
  const usesPicked = useRef(enough);
  first.current ??= saved ? settle(fromPicked ? repick(saved, media, trip.picked) : saved, flights) : suggest(media, trip, flights, trip.picked);
  const [plan, setPlan] = useState<ReelPlan>(first.current);
  const [picked, setPicked] = useState<number | null>(null);
  const [shape, setShape] = useState<Shape>('tall');

  const [run, setRun] = useState<Run | null>({ from: 0 });
  /** Where it stands while it isn't playing. */
  const [at, setAt] = useState(0);
  const [showing, setShowing] = useState(0);
  const now = useRef(0);

  const [choosing, setChoosing] = useState<{ for: number | 'new' } | null>(null);
  /** The ticks, while all the pictures are being chosen at once. */
  const [ticks, setTicks] = useState<string[] | null>(null);
  const [said, setSaid] = useState<{ text: string; removed?: boolean }>(() => ({
    text: !saved ? '' : fromPicked ? grounded(settle(saved, flights), first.current!) : !same(saved, first.current!) ? 'The flights this reel was made with have changed since. Saving it makes it again with the ones there are now.' : '',
  }));
  /** The shots taken out, the last of them last: each can be put back, whatever is done in between. */
  const [out, setOut] = useState<Taken[]>([]);
  const [note, setNote] = useState('');
  /** What was put by before the page went away has been brought back, and what the reel on the site has done since. */
  const [restored, setRestored] = useState<'same' | 'newer' | null>(null);
  /** What "Start again" took away, for as long as nothing has been done since. */
  const [dropped, setDropped] = useState<{ plan: ReelPlan; base: string | null; restored: 'same' | 'newer'; used: boolean } | null>(null);
  /** The photos the preview couldn't get. One just added to the trip is among them until the site has been built with it. */
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set<string>());
  /** The shapes it has been looked at in. */
  const [looked, setLooked] = useState<ReadonlySet<Shape>>(new Set<Shape>(['tall']));
  const [phase, setPhase] = useState<Phase>({ at: 'closed' });
  const [removing, setRemoving] = useState<{ busy: boolean; error: string } | null>(null);

  const shots = useRef<HTMLOListElement>(null);
  const shotsPanel = useRef<HTMLDivElement>(null);
  const earlier = useRef<HTMLButtonElement>(null);
  const later = useRef<HTMLButtonElement>(null);
  const titleBox = useRef<HTMLInputElement>(null);
  /** The shot the keyboard goes to once the row is drawn again, when the button it was on has gone. */
  const toShot = useRef<number | null>(null);

  const found = useMemo(() => problems(plan, media), [plan, media]);
  const shown = useMemo(() => playable(plan, media), [plan, media]);
  const used = useMemo(() => new Set(plan.shots.map((s) => s.src)), [plan]);
  const changed = !same(plan, orig ?? first.current);
  const isNew = !orig;
  /** The reel on the site has a photo that has been taken off it since, so the trip's page doesn't show the reel (src/lib/reel.ts). */
  const resting = !!orig && orig.shots.some((s) => !media.some((m) => m.src === s.src));
  /** One picture for all the filters, the same all along: the trip's own choice, or one from the middle of the reel. */
  const [sample] = useState(() => (media.some((m) => m.src === trip.hero) ? trip.hero! : plan.shots[Math.floor(plan.shots.length / 2)].src));

  /* ---- what is put by ---- */

  const [drafts] = useState(() => draftsFor(`reel:${trip.id}`, () => sessionStorage, () => localStorage));
  const leaving = useRef(false);
  /** The plan that was put by, as it was read back. */
  const readBack = useRef<ReelPlan | null>(null);
  const kept = useRef<{ key: string; kept: Kept }>({ key: '', kept: nothingKept() });
  const making = useRef<{ stop: AbortController; over: Promise<void>; asked?: boolean } | null>(null);

  useEffect(() => {
    // A title typed before the page's script came is on the screen already: take it.
    const typed = titleBox.current?.value;
    let from: ReelPlan = typed != null && typed !== first.current!.title ? { ...first.current!, title: typed } : first.current!;
    const draft = readDraft(drafts.read(), flights);
    if (draft && !same(draft.plan, first.current!)) {
      const was = { plan: draft.plan, base: draft.version, restored: draft.version === firstVersion ? 'same' as const : 'newer' as const, used: madeFrom(trip.picked, draft.picks) };
      // Pictures chosen since it was put by are what they came for: it opens with those, and what was put by is there to be brought back.
      if (fromPicked && JSON.stringify(draft.picks?.waiting ?? []) !== JSON.stringify(trip.picked)) setDropped(was);
      else {
        from = readBack.current = was.plan;
        base.current = was.base;
        usesPicked.current = was.used;
        setRestored(was.restored);
        setSaid({ text: '' }); // that was about the reel it would have opened with
      }
    }
    if (from !== first.current) setPlan(from);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setRun(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, as the page arrives

  // Where nothing can be kept, only the question on leaving stands between them and a lost change.
  const putBy = useCallback((p: ReelPlan): boolean => drafts.put(draftText(base.current, p, { waiting: trip.picked, used: usesPicked.current })), [drafts, trip.picked]);
  const forget = useCallback(() => drafts.forget(), [drafts]);
  const opened = useRef(true);
  useEffect(() => {
    if (opened.current) { opened.current = false; return; } // what the page opened with is not a change
    if (plan === readBack.current) return; // nor is what was put by: it is there already
    if (changed) putBy(plan); else forget();
  }, [plan, changed, putBy, forget]);

  // What only the flights changed since is nobody's work, and nothing to be asked about.
  const untouched = orig === saved && same(plan, first.current!);
  useLeaveWarning(() => !leaving.current && ((changed && !untouched) || !!making.current || !!kept.current.kept.tall));

  /* ---- playing it ---- */

  /** The moment to stand at for a shot, in what is played (which leaves out a shot whose photo has gone). */
  const stand = (p: ReelPlan, shot: number): number | null => {
    const played = playable(p, media);
    const i = played.shots.indexOf(shot);
    return i < 0 ? null : stillAt(played.plan, i);
  };
  /** Stand at a shot: as it is chosen, or when something about it has changed. */
  function standAt(p: ReelPlan, shot: number) {
    setRun(null);
    const t = stand(p, shot);
    if (t !== null) setAt(t);
  }
  /** Play one shot through, from `lead` seconds before it is all there, and stop on it. */
  function playShot(p: ReelPlan, shot: number, lead = 0) {
    const played = playable(p, media);
    const i = played.shots.indexOf(shot);
    if (i < 0) return;
    const line = timeline(played.plan);
    setAt(stillAt(played.plan, i));
    // From where the one before it ends: a flight begins well before the photo it brings is seen.
    setRun({ from: Math.max(0, (line[i - 1]?.end ?? 0) - lead), until: line[i].end });
  }
  /** From the start, unless they asked their device for less motion: then it stands at its first frame until Play. */
  function playAll() {
    now.current = 0;
    setAt(0);
    setRun(matchMedia('(prefers-reduced-motion: reduce)').matches ? null : { from: 0 });
  }
  const toggle = () => {
    if (run) { setAt(now.current); setRun(null); } else setRun({ from: now.current });
  };
  const onMoment = (t: number, i: number) => { now.current = t; setShowing(shown.shots[i] ?? 0); };

  /* ---- changing it ---- */

  function choose(i: number) {
    setPicked(i);
    setSaid({ text: '' });
    standAt(plan, i);
  }
  // On a phone the shot's own panel is below the fold: bring the row, and what is under it, up beneath the reel.
  useEffect(() => {
    if (picked === null) return;
    shots.current?.children[picked]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (matchMedia('(max-width: 899.98px)').matches) shotsPanel.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [picked]);

  function change(part: Partial<Shot>) {
    if (picked === null) return;
    const next = settle(changeShot(plan, picked, part), flights);
    setPlan(next);
    standAt(next, picked);
    const lost = grounded(plan, next);
    if (lost) setSaid({ text: lost });
  }
  function join(how: Join) {
    if (picked === null) return;
    const next = settle(changeShot(plan, picked, { join: how }), flights);
    setPlan(next);
    playShot(next, picked, 0.7); // from a little before, so the join itself is seen
  }
  function move(by: -1 | 1) {
    if (picked === null) return;
    const to = picked + by;
    const next = settle(moveShot(plan, picked, to), flights);
    if (next === plan) return;
    setPlan(next);
    setPicked(to);
    standAt(next, to);
    setSaid({ text: `Now shot ${to + 1} of ${next.shots.length}. ${grounded(plan, next)}` });
    // The button just pressed stops working at either end, and would drop the keyboard: it goes to the other.
    if (to === 0) later.current?.focus(); else if (to === next.shots.length - 1) earlier.current?.focus();
  }
  function remove() {
    if (picked === null) return;
    const next = settle(removeShot(plan, picked), flights);
    if (next === plan) return;
    const i = Math.min(picked, next.shots.length - 1);
    setPlan(next);
    setPicked(i);
    standAt(next, i);
    setSaid({ text: `Shot ${picked + 1} is out. ${grounded(plan, next)}`, removed: true });
    setOut((o) => [...o, { shot: plan.shots[picked], at: picked, next: plan.shots[picked + 1] }]);
    toShot.current = i;
  }
  function putBack(was: Taken) {
    setOut((o) => o.filter((x) => x !== was));
    const at = Math.min(was.at, plan.shots.length);
    const next = settle(putBackShot(plan, at, was), flights);
    if (next === plan) return;
    setPlan(next);
    setPicked(at);
    standAt(next, at);
    setSaid({ text: `Shot ${at + 1} is back. ${grounded(plan, next)}` });
    toShot.current = at;
  }
  useEffect(() => {
    if (toShot.current === null) return;
    (shots.current?.children[toShot.current]?.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
    toShot.current = null;
  }, [plan]);
  const open = (what: { for: number | 'new' }) => { if (run) { setAt(now.current); setRun(null); } setChoosing(what); };
  const take = useCallback((m: ReelMedia) => {
    const what = choosing?.for;
    if (what === undefined) return;
    const next = settle(what === 'new' ? addShot(plan, m) : swapShot(plan, what, m, media), flights);
    const i = what === 'new' ? next.shots.length - 1 : what;
    setPlan(next);
    setPicked(i);
    standAt(next, i);
    setSaid({ text: what === 'new' ? `Added as shot ${i + 1}. Move it with Earlier.` : grounded(plan, next) });
    if (!canAdd(next)) toShot.current = i; // "Add a shot" has gone, and the keyboard was on it
    setChoosing(null);
  }, [choosing, plan, media, flights]); // eslint-disable-line react-hooks/exhaustive-deps -- standAt reads only these

  /** A photo that is in it twice takes up two of its places. */
  const room = LIMITS.shots.max - (plan.shots.length - used.size);
  function chooseAll() {
    if (run) { setAt(now.current); setRun(null); }
    setTicks(plan.shots.flatMap((s) => (mediaOf(s, media) ? [s.src] : [])));
  }
  function chosenAll() {
    const mine = ticks;
    setTicks(null);
    if (!mine) return;
    const next = settle(repick(plan, media, mine), flights);
    if (next === plan) return;
    const gone = plan.shots.flatMap((shot, i) => (next.shots.some((s) => s.src === shot.src) ? [] : [{ shot, at: i, next: plan.shots[i + 1] }]));
    const came = next.shots.filter((s) => !used.has(s.src)).length;
    setPicked(null);
    setPlan(next);
    setOut((o) => [...o, ...gone]);
    setSaid({ text: [came ? `${came} added.` : '', gone.length ? `${gone.length} taken out.` : '', grounded(plan, next)].filter(Boolean).join(' ') });
    playAll();
  }

  function startAgain() {
    setDropped({ plan, base: base.current, restored: restored ?? 'same', used: usesPicked.current });
    base.current = version.current;
    usesPicked.current = enough;
    setRestored(null);
    setPicked(null);
    setSaid({ text: '' });
    setOut([]);
    setPlan(first.current!);
    playAll();
  }
  function bringBack(was: NonNullable<typeof dropped>) {
    base.current = was.base;
    usesPicked.current = was.used;
    setRestored(was.restored);
    setDropped(null);
    setPicked(null);
    setSaid({ text: '' });
    setPlan(was.plan);
    playAll();
  }
  const toTitle = () => { titleBox.current?.focus(); };
  function look(as: Shape) {
    setShape(as);
    setLooked((l) => new Set([...l, as]));
  }

  /* ---- saving it ---- */

  async function save() {
    // Whatever was making before has to have let go of the encoder first.
    const before = making.current;
    if (before && !before.stop.signal.aborted) return;
    const stop = new AbortController();
    let ended = () => {};
    const mine = { stop, over: new Promise<void>((ok) => { ended = ok; }), asked: false };
    making.current = mine;
    setRun(null);
    setNote('');
    const key = planKey(plan);
    if (kept.current.key !== key) kept.current = { key, kept: nothingKept() };
    setPhase({ at: 'making', along: { step: kept.current.kept.tall ? (kept.current.kept.wide ? 'send' : 'wide') : 'tall', done: 0 } });
    const sleep = stayAwake();
    try {
      await before?.over;
      const [{ makeCut, ReelError }, { sendCut }] = await Promise.all([import('./make.ts'), import('./send.ts')])
        .catch(() => { throw new Error('couldn’t load what makes the reel (check the connection, then try again)'); });
      const out = await publish(
        { trip: trip.id, version: version.current, plan, ...(usesPicked.current ? { picked: trip.picked } : {}) }, kept.current.kept,
        {
          make: (p, s, onProgress, signal) => makeCut(p, s, onProgress, signal).catch((e) => {
            if (signal.aborted || e instanceof ReelError) throw e;
            console.error(e);
            throw new Error('the reel couldn’t be made here. Try again, or make it on the laptop: what you chose is kept on this page');
          }),
          send: (cut, s, onFile, signal) => sendCut(cut, s, onFile, { signal }),
          save: (body) => { mine.asked = true; return ask(body); },
        },
        (along) => { if (!stop.signal.aborted) setPhase((p) => ({ at: 'making', along, asking: p.at === 'making' && p.asking })); },
        stop.signal,
      );
      version.current = out.versions?.[`src/content/reels/${trip.id}.json`] ?? version.current;
      base.current = version.current;
      usesPicked.current = false;
      kept.current = { key: '', kept: nothingKept() };
      setOrig(plan);
      forget();
      setRestored(null);
      setPhase({ at: 'closed' });
      setNote(publishedNote(hosted, out.commit));
      setDropped(null);
      setSaid({ text: '' });
      setOut([]);
      playAll();
    } catch (e) {
      if (stop.signal.aborted) return; // stopped on purpose: the page went back to editing when it was
      setPhase({ at: 'failed', failure: failureOf(e, { hosted, plan: putBy(plan) ? 'kept' : 'lost' }) });
    } finally {
      sleep();
      ended();
      if (making.current === mine) making.current = null;
    }
  }
  function stopMaking() {
    if (making.current?.asked) return; // the site has been asked to publish it: it can't be said that nothing was
    making.current?.stop.abort();
    setPhase({ at: 'closed' });
    setNote(`Stopped. Nothing was ${hosted ? 'published' : 'saved'}, and the shots are as you left them.`);
  }
  function reload() {
    leaving.current = putBy(plan); // it is kept, so there is nothing to ask
    location.reload();
  }

  async function takeOff() {
    setRemoving({ busy: true, error: '' });
    try {
      const out = await ask({ trip: trip.id, version: version.current, remove: true });
      version.current = base.current = null;
      setOrig(null);
      setRemoving(null);
      setNote(removedNote(hosted, out.commit));
    } catch (e) {
      setRemoving({ busy: false, error: failureOf(e, { hosted, plan: 'kept', removing: true }).text });
    }
  }

  /* ---- the page ---- */

  const shot = picked === null ? null : plan.shots[picked] ?? null;
  const about = (what: 'title' | 'reel') => found.find((p) => p.at === what)?.text;
  /** The shots whose photo is the trip's, but isn't to be had yet, as they are counted on the page. */
  const waiting = plan.shots.flatMap((s, i) => (missing.has(s.src) && mediaOf(s, media) ? [i + 1] : []));
  const seen = picked === null ? 0 : (({ seen: a, gone: b }) => b - a)(timeline(plan)[picked]);

  return (
    <div className="re-page">
      <Page
        {...heading(trip)}
        lede={fromPicked && orig === saved ? (isNew ? 'Here’s a start, made from the pictures you chose. Tap a shot to change it.'
            : `Made from the pictures you chose. The reel on the trip’s page stays as it is until you ${hosted ? 'publish' : 'save'} this one.`)
          : !isNew ? (resting ? 'The trip’s page has its photo back for now, because something in this reel isn’t among the trip’s photos any more. Change the marked shot, then publish.' : 'This is the reel on the trip’s page. Tap a shot to change it.')
          : firstVersion && !saved && version.current === firstVersion ? 'The reel on the site can’t be opened here, so this is a new start. Saving it puts it in that one’s place.'
          : 'Here’s a start, made from the trip’s photos. Tap a shot to change it.'}
      >
        {restored ? (
          <div className="ad-banner re-back" role="status">
            <span>
              {restored === 'same' ? 'This is what you were working on, not published yet.'
                : version.current ? 'This is what you were working on. The reel on the site has changed since, and publishing this puts it in that one’s place.'
                : 'This is what you were working on. The reel that was on the site has been removed since, and publishing this puts one there again.'}
            </span>
            <TextButton onClick={startAgain}>{fromPicked && orig === saved ? 'Use the pictures you chose' : orig ? 'Use the one on the site' : 'Start again'}</TextButton>
          </div>
        ) : dropped && same(plan, first.current) ? (
          <div className="ad-banner re-back" role="status">
            <span>{fromPicked && orig === saved ? 'This is made from the pictures you chose.' : orig ? 'This is the reel on the site.' : 'This is a new start.'}</span>
            <TextButton onClick={() => bringBack(dropped)}>Bring back what I had</TextButton>
          </div>
        ) : null}

        <div className="re-cols">
          <Screen plan={shown.plan} shape={shape} onShape={look} run={run} at={at} onMissing={setMissing} onToggle={toggle} onEnd={() => setRun(null)} onMoment={onMoment} />

          <div className="re-side">
            <div ref={shotsPanel} className="re-anchor">
              <Panel
                id="re-shots" className="re-shots" title="Shots" count={plan.shots.length}
                actions={<span className="re-total"><span className="mono">{wholeSecs(plan)}</span> seconds</span>}
              >
                {about('reel') ? <p className="re-bad" role="alert">{about('reel')}</p> : null}
                {waiting.length ? (
                  <p className="re-bad" role="status">
                    {waiting.length > 1 ? `Shots ${waiting.join(', ')} can’t be shown yet.` : `Shot ${waiting[0]} can’t be shown yet.`} A photo just added is here in a few minutes, and the reel can be {hosted ? 'published' : 'saved'} then.
                  </p>
                ) : null}
                <ol className="re-strip" ref={shots}>
                  {plan.shots.map((s, i) => {
                    const bad = found.some((p) => p.at === i) || missing.has(s.src);
                    return (
                      <li key={i} className={showing === i && run ? 'is-showing' : undefined}>
                        <button
                          type="button" className="re-thumb" aria-pressed={picked === i} onClick={() => choose(i)}
                          aria-label={`Shot ${i + 1}: ${[s.words || mediaOf(s, media)?.title || (s.video ? 'a video' : 'a photo'), s.small].filter(Boolean).join(', ')}${s.video ? ', video' : ''}${bad ? '. Something to fix' : ''}`}
                        >
                          <Thumb key={s.src} src={s.src} style={{ objectPosition: `${s.focus[0] * 100}% ${s.focus[1] * 100}%` }} />
                          <span className="mono re-thumb__n">{i + 1}</span>
                          {bad ? <span className="re-thumb__bad" aria-hidden="true">!</span> : null}
                        </button>
                      </li>
                    );
                  })}
                  {canAdd(plan) ? <li><button type="button" className="re-thumb re-thumb--add" onClick={() => open({ for: 'new' })}>Add a shot</button></li> : null}
                </ol>
                <Status>{said.text}{out.length && canAdd(plan) ? <> <TextButton onClick={() => putBack(out.at(-1)!)}>{said.removed ? 'Put it back' : 'Put back the shot you took out'}</TextButton></> : null}</Status>
                <Button className="re-several" onClick={chooseAll}>Choose the pictures</Button>
              </Panel>
            </div>

            {shot && picked !== null ? (
              <ShotPanel
                shot={shot} media={mediaOf(shot, media)} at={picked} count={plan.shots.length} shape={shape} seen={seen}
                canFly={!!flightInto(plan.shots[picked - 1], shot, flights)} part={flownPart(plan, picked)}
                titled={!!plan.title.trim() && (picked === 0 || picked === plan.shots.length - 1)}
                canRemove={canRemove(plan)} found={found.filter((p) => p.at === picked)} earlier={earlier} later={later}
                onChange={change} onPlay={() => playShot(plan, picked)} onJoin={join} onMove={move} onSwap={() => open({ for: picked })} onRemove={remove} onTitle={toTitle}
              />
            ) : null}

            <Panel title="The whole reel" className="re-whole">
              <Field label="Title" hint={about('title') ? <span className="re-bad">{about('title')}</span> : 'Large, over the first shot and the last. Leave it empty for none.'}>
                <TextInput
                  ref={titleBox} value={plan.title} maxLength={LIMITS.title} autoComplete="off" aria-invalid={!!about('title')}
                  onChange={(e) => {
                    const next = { ...plan, title: e.target.value };
                    setPlan(next);
                    if (!run) standAt(next, 0); // where the title is
                  }}
                />
              </Field>
              <Filters src={sample} value={plan.look} onPick={(look) => setPlan((p) => ({ ...p, look }))} />
            </Panel>

            {orig ? (
              <Panel title="Remove the reel" note="The trip’s page goes back to its photo.">
                <Button variant="danger" onClick={() => { setRun(null); setRemoving({ busy: false, error: '' }); }}>Remove the reel</Button>
              </Panel>
            ) : null}
          </div>
        </div>

        <EditorFoot line={footLine({ problems: found, isNew, changed, hosted })} note={note} noteRole="status">
          <Button variant="primary" disabled={found.length > 0 || (!isNew && !changed)} onClick={() => { setRun(null); setPhase({ at: 'review' }); }}>
            {hosted ? 'Review & publish' : 'Review & save'}
          </Button>
        </EditorFoot>

        <Picker
          open={!!choosing} title={choosing?.for === 'new' ? 'Add a shot' : 'Choose another photo'} media={media} used={used}
          current={choosing && choosing.for !== 'new' ? plan.shots[choosing.for]?.src ?? null : null} onPick={take} onClose={() => setChoosing(null)}
        />
        <Ticks open={!!ticks} media={media} chosen={ticks ?? []} most={room} least={LIMITS.shots.min} onChange={setTicks} onDone={chosenAll} onCancel={() => setTicks(null)} />
        <Saving
          phase={phase} hosted={hosted} facts={`${plan.shots.length} shots, ${wholeSecs(plan)} seconds, ${lookLabel(plan.look)}`} changes={orig ? reviewChanges(orig, plan) : null}
          unseen={!looked.has('wide')} onLook={() => { setPhase({ at: 'closed' }); look('wide'); playAll(); }}
          onStart={() => void save()} onStop={stopMaking} onClose={() => setPhase({ at: 'closed' })} onReload={reload}
          onAsk={(asking) => setPhase((p) => (p.at === 'making' ? { ...p, asking } : p))}
        />
        <Dialog
          open={!!removing} title="Remove the reel?" onClose={() => { if (!removing?.busy) setRemoving(null); }}
          actions={<>
            <Button disabled={removing?.busy} onClick={() => setRemoving(null)}>Keep it</Button>
            <Button variant="danger" disabled={removing?.busy} onClick={() => void takeOff()}>Remove it</Button>
          </>}
        >
          <p className="re-why">The trip’s page goes back to its photo, and both videos are deleted from the site. The shots stay on this page until you leave it.</p>
          <p className="dlg-err" role="alert">{removing?.error}</p>
        </Dialog>
      </Page>
    </div>
  );
}
