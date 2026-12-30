/**
 * The reel itself, playing in a canvas, with its Play button and the switch between the two shapes.
 * It draws nothing: ./stage.ts does. This says which moment, and keeps to the last thing asked,
 * since getting a photo takes a while and they may have moved on by the time it is here.
 *
 * What the stage can't have yet is a dark card, and everything else goes on. Only when there is
 * nothing at all to see is the picture covered with words, and Play then tries again from nothing.
 */
import { useEffect, useRef, useState } from 'react';
import { SHAPES, frameAt, reelSecs, type ReelPlan, type Shape } from '../../reel.ts';
import { Button, Segmented } from '../../ui/index.ts';
import { clock } from '../../video-rules.ts';
import type { Stage, Standing } from './stage.ts';

/** Play from a moment, on a loop, or as far as `until` and stop. A new object each time it is asked for. */
export interface Run { from: number; until?: number }

const SHAPE_CHOICES = [{ value: 'tall', label: 'Phone' }, { value: 'wide', label: 'Laptop' }] as const;

/** A stage and the drawing on its way in it: one at a time, and the last one asked for is always drawn. */
interface Held { stage: Stage; drawing: boolean; again: boolean }

/** Shorter waits than this aren't worth saying. */
const WORTH_SAYING = 500;

export function Screen({ plan, shape, onShape, run, at, onToggle, onEnd, onMoment, onMissing }: {
  /** What to play: every photo in it is one the trip has. */
  plan: ReelPlan;
  shape: Shape;
  onShape(shape: Shape): void;
  /** Playing, or null for standing still at `at`. */
  run: Run | null;
  at: number;
  onToggle(): void;
  /** It came to `until`. */
  onEnd(): void;
  /** Where it is, and which shot that is. Told as either changes, by about a tenth of a second. */
  onMoment(t: number, shot: number): void;
  /** The `src` of each shot whose photo or video couldn't be had. Told as it changes, and empty once all are in. */
  onMissing?(srcs: ReadonlySet<string>): void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const held = useRef<Held | null>(null);
  /** Something is on its way, and has been for long enough to say so. */
  const [getting, setGetting] = useState(true);
  const [slow, setSlow] = useState(false);
  /** There is nothing to see, and why is in the console. */
  const [broken, setBroken] = useState(false);
  /** Each try from nothing has a new canvas: one that lost the graphics chip may never have it back. */
  const [tries, setTries] = useState(0);
  const [secs, setSecs] = useState(0);
  const now = useRef(0);
  /** The run that is being played, so that a change to the plan goes on from where it is and not from the start. */
  const ran = useRef<Run | null>(null);
  const turn = useRef(0);
  const missing = useRef<ReadonlySet<string>>(new Set());
  const latest = useRef({ plan, run, at, onEnd, onMoment, onMissing, broken });
  latest.current = { plan, run, at, onEnd, onMoment, onMissing, broken };

  function moment(t: number) {
    const { plan: p, run: r } = latest.current;
    now.current = t;
    if (r?.until !== undefined && ran.current === r && (t >= r.until || t < r.from - 0.5)) { latest.current.onEnd(); return; }
    setSecs(Math.floor(t));
    latest.current.onMoment(t, frameAt(p, t).a.shot);
  }

  function mark({ missing: lost, coming }: Standing) {
    // One that is being asked for again is still missing until it is here, also when another stage does the asking.
    const next = new Set([...lost, ...[...missing.current].filter((src) => coming.has(src))]);
    if (next.size === missing.current.size && [...next].every((src) => missing.current.has(src))) return;
    missing.current = next;
    latest.current.onMissing?.(next);
  }

  async function still(h: Held) {
    if (h.drawing) { h.again = true; return; }
    h.drawing = true;
    try {
      do {
        h.again = false;
        await h.stage.draw(latest.current.at);
      } while (h.again && held.current === h && !latest.current.run);
    } finally { h.drawing = false; }
  }

  async function follow() {
    const h = held.current;
    if (!h) return;
    const mine = ++turn.current;
    if (!latest.current.run) h.stage.pause();
    try {
      await h.stage.load(latest.current.plan);
      if (mine !== turn.current || held.current !== h) return;
      const { run: r, at: t } = latest.current;
      if (r) {
        const from = r === ran.current ? now.current : r.from;
        ran.current = r;
        h.stage.play(from);
      } else {
        ran.current = null;
        now.current = t;
        await still(h);
        if (mine === turn.current) moment(t);
      }
    } catch (e) {
      if (mine !== turn.current || held.current !== h) return;
      console.error(e);
      setBroken(true);
    }
  }

  function press() {
    if (broken || (!run && held.current?.stage.lost)) setTries((n) => n + 1);
    if (!broken || !run) onToggle();
  }

  // One stage to a canvas, and one canvas to a shape (`key` below): the one before gives back all it held.
  useEffect(() => {
    let over = false;
    let stage: Stage | null = null;
    let down = false;
    setGetting(true);
    import('./stage.ts').then(({ createStage }) => {
      if (over || !canvas.current) return;
      stage = createStage(canvas.current, shape, {
        time: (t) => { if (!over) moment(t); },
        standing: (s) => {
          if (over) return;
          if (s.broken && !down) console.error(s.broken);
          const back = down && !s.broken;
          down = !!s.broken;
          setGetting(s.getting);
          setBroken(down);
          mark(s);
          if (back) void follow(); // what was asked for meanwhile was refused
        },
      });
      held.current = { stage, drawing: false, again: false };
      void follow();
    }).catch((e) => { console.error(e); if (!over) setBroken(true); });
    return () => { over = true; held.current = null; stage?.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what it plays is followed below
  }, [shape, tries]);
  useEffect(() => { void follow(); }, [plan, run, at]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!getting) { setSlow(false); return; }
    const timer = setTimeout(() => setSlow(true), WORTH_SAYING);
    return () => clearTimeout(timer);
  }, [getting]);

  // A phone takes the graphics chip away while it is locked, and doesn't always give it back.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const looked = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      // It is given a moment to come back by itself, which leaves everything where it was.
      timer = setTimeout(() => {
        const h = held.current;
        if (h ? h.stage.lost : latest.current.broken) setTries((n) => n + 1);
      }, 1000);
    };
    document.addEventListener('visibilitychange', looked);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', looked); };
  }, []);

  const { w, h } = SHAPES[shape];
  return (
    <section className={`re-screen re-screen--${shape}`} aria-label="The reel">
      {/* The button beside it does the same: a tap on the picture is only what a thumb tries first. */}
      <div className="re-screen__frame" style={{ aspectRatio: `${w} / ${h}` }} onClick={press}>
        <canvas key={`${shape} ${tries}`} ref={canvas} width={w} height={h} role="img" aria-label={`The reel as a ${shape === 'tall' ? 'phone' : 'laptop'} shows it`} />
        <p className="re-screen__say" role="status">
          {broken ? 'The reel can’t be shown here just now. Your changes are safe. Check the connection and press Play, or try another browser.' : null}
        </p>
      </div>
      <div className="re-screen__bar">
        <Segmented label="Shown as on a" choices={SHAPE_CHOICES} value={shape} onChange={onShape} />
        <Button className="re-play" onClick={press}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
            {run && !broken ? <path d="M3 2h4v12H3zM9 2h4v12H9z" /> : <path d="M3.5 1.5 14 8 3.5 14.5z" />}
          </svg>
          {run && !broken ? 'Pause' : 'Play'}
        </Button>
        <div className="re-when">
          <span className="mono re-time">{clock(secs)} of {clock(reelSecs(plan))}</span>
          <span className="re-wait" role="status">{slow && !broken ? 'Getting the photos…' : null}</span>
        </div>
      </div>
    </section>
  );
}
