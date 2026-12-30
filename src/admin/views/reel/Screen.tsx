/**
 * The reel itself, playing in a canvas, with its Play button and the switch between the two shapes.
 * It draws nothing: ./stage.ts does. This says which moment, and keeps to the last thing asked,
 * since getting a photo takes a while and they may have moved on by the time it is here.
 */
import { useEffect, useRef, useState } from 'react';
import { SHAPES, frameAt, reelSecs, type ReelPlan, type Shape } from '../../reel.ts';
import { Button, Segmented } from '../../ui/index.ts';
import { clock } from '../../video-rules.ts';
import type { Stage } from './stage.ts';

/** Play from a moment, on a loop, or as far as `until` and stop. A new object each time it is asked for. */
export interface Run { from: number; until?: number }

const SHAPE_CHOICES = [{ value: 'tall', label: 'Phone' }, { value: 'wide', label: 'Laptop' }] as const;

/** A stage and the drawing on its way in it: one at a time, and the last one asked for is always drawn. */
interface Held { stage: Stage; drawing: boolean; again: boolean }

export function Screen({ plan, shape, onShape, run, at, onToggle, onEnd, onMoment }: {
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
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const held = useRef<Held | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [secs, setSecs] = useState(0);
  const now = useRef(0);
  /** The run that is being played, so that a change to the plan goes on from where it is and not from the start. */
  const ran = useRef<Run | null>(null);
  const turn = useRef(0);
  const latest = useRef({ plan, run, at, onEnd, onMoment });
  latest.current = { plan, run, at, onEnd, onMoment };

  function moment(t: number) {
    const { plan: p, run: r } = latest.current;
    now.current = t;
    if (r?.until !== undefined && ran.current === r && (t >= r.until || t < r.from - 0.5)) { latest.current.onEnd(); return; }
    setSecs(Math.floor(t));
    latest.current.onMoment(t, frameAt(p, t).a.shot);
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
      setState('ready');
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
      setState('failed');
    }
  }

  // One stage to a canvas, and one canvas to a shape (`key` below): the one before gives back all it held.
  useEffect(() => {
    let over = false;
    let stage: Stage | null = null;
    setState('loading');
    import('./stage.ts').then(({ createStage }) => {
      if (over || !canvas.current) return;
      stage = createStage(canvas.current, shape, {
        time: (t) => { if (!over) moment(t); },
        failed: (e) => { console.error(e); if (!over) setState('failed'); },
      });
      held.current = { stage, drawing: false, again: false };
      void follow();
    }).catch((e) => { console.error(e); if (!over) setState('failed'); });
    return () => { over = true; held.current = null; stage?.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what it plays is followed below
  }, [shape]);
  useEffect(() => { void follow(); }, [plan, run, at]); // eslint-disable-line react-hooks/exhaustive-deps

  const { w, h } = SHAPES[shape];
  return (
    <section className={`re-screen re-screen--${shape}`} aria-label="The reel">
      {/* The button beside it does the same: a tap on the picture is only what a thumb tries first. */}
      <div className="re-screen__frame" style={{ aspectRatio: `${w} / ${h}` }} onClick={onToggle}>
        <canvas key={shape} ref={canvas} width={w} height={h} role="img" aria-label={`The reel as a ${shape === 'tall' ? 'phone' : 'laptop'} shows it`} />
        <p className="re-screen__say" role="status">
          {state === 'loading' ? 'Getting the photos…' : state === 'failed' ? 'The reel can’t be shown here just now. Your changes are safe. Check the connection, or try another browser.' : null}
        </p>
      </div>
      <div className="re-screen__bar">
        <Segmented label="Shown as on a" choices={SHAPE_CHOICES} value={shape} onChange={onShape} />
        <Button className="re-play" onClick={onToggle}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
            {run ? <path d="M3 2h4v12H3zM9 2h4v12H9z" /> : <path d="M3.5 1.5 14 8 3.5 14.5z" />}
          </svg>
          {run ? 'Pause' : 'Play'}
        </Button>
        <span className="mono re-time">{clock(secs)} of {clock(reelSecs(plan))}</span>
      </div>
    </section>
  );
}
