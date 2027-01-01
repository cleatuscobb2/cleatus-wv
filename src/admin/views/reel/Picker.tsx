/**
 * Every photo and video of the trip, by the entry it is in: to choose one from (`Picker`), or to
 * tick all the ones a reel is to be made of (`Ticks`). Some trips have two hundred and more, so it is built only when it is opened, a group that is off the screen
 * isn't laid out (reel.css), and a picture is fetched as it comes into view.
 */
import { memo, useEffect, useMemo, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import type { ReelMedia } from '../../reel.ts';
import { LIMITS } from '../../reel.ts';
import { Button, Dialog, Field, Select, Status, TextButton } from '../../ui/index.ts';
import { Thumb } from '../editor/Thumb.tsx';
import { dayWords, groupMedia, tick, ticksLine } from './reel-form.ts';

/** With this many entries it is a long way down: there is a list to jump by. */
const LONG = 8;

const NONE: ReadonlySet<string> = new Set<string>();

const Photos = memo(function Photos({ media, pressed, used = NONE, full, onPick }: {
  media: readonly ReelMedia[];
  /** The ones chosen. */
  pressed: ReadonlySet<string>;
  /** The ones to mark as in the reel already. */
  used?: ReadonlySet<string>;
  /** There is no room for another: the ones that aren't chosen can't be. */
  full?: boolean;
  onPick(m: ReelMedia): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => groupMedia(media), [media]);
  // It opens at the photo it is about, so its neighbours are the first thing seen. A frame later:
  // this is built before the dialog round it is opened, and nothing in a closed one takes the keyboard.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const mine = box.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      mine?.scrollIntoView({ block: 'center' });
      (mine ?? box.current?.querySelector('button'))?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  /** Arrows go from photo to photo, on top of Tab: two hundred is a lot of Tab. */
  function arrows(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step || !(e.target instanceof HTMLButtonElement)) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('.re-photo')];
    let to = all.indexOf(e.target) + step;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      // The nearest one in the row above or below, by where it is on the screen.
      const here = e.target.getBoundingClientRect();
      while (all[to] && Math.abs(all[to].getBoundingClientRect().top - here.top) < here.height / 2) to += step;
      const row = all[to]?.getBoundingClientRect().top;
      const off = (b?: HTMLButtonElement) => (b && b.getBoundingClientRect().top === row ? Math.abs(b.getBoundingClientRect().left - here.left) : Infinity);
      while (off(all[to + step]) < off(all[to])) to += step;
    }
    all[to]?.focus();
  }

  return (
    <>
      {groups.length > LONG ? (
        <Field label="Go to" className="re-jump">
          <Select defaultValue="" onChange={(e) => {
            const g = box.current?.children[Number(e.target.value)];
            g?.scrollIntoView({ block: 'start' });
          }}>
            <option value="" disabled>Choose an entry…</option>
            {groups.map((g, i) => <option key={g.key} value={i}>{g.day ? `${dayWords(g.day)}: ` : ''}{g.title}</option>)}
          </Select>
        </Field>
      ) : null}
      <div className="re-groups" ref={box} onKeyDown={arrows}>
        {groups.map((g) => (
          <section className="re-group" key={g.key} aria-label={g.title} style={{ containIntrinsicSize: `auto ${3 + Math.ceil(g.items.length / 3) * 5.4}rem` }}>
            <h3 className="re-group__h">{g.title}{g.day ? <> <span className="mono">{dayWords(g.day)}</span></> : null}</h3>
            <div className="re-photos">
              {g.items.map((m, i) => (
                <button
                  key={`${i}:${m.src}`} type="button" className="re-photo" aria-pressed={pressed.has(m.src)} onClick={() => onPick(m)}
                  aria-disabled={full && !pressed.has(m.src) ? true : undefined}
                  aria-label={`${g.title}, ${m.video ? 'video' : 'photo'} ${i + 1} of ${g.items.length}${used.has(m.src) ? ', in the reel' : ''}`}
                >
                  <Thumb src={m.src} />
                  {m.video ? <span className="re-tag re-tag--film">Video</span> : null}
                  {used.has(m.src) ? <span className="re-tag">In the reel</span> : null}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
});

export function Picker({ open, title, media, current, used, onPick, onClose }: {
  open: boolean;
  title: string;
  media: readonly ReelMedia[];
  /** The photo it would take the place of. */
  current: string | null;
  used: ReadonlySet<string>;
  onPick(m: ReelMedia): void;
  onClose(): void;
}) {
  const pressed = useMemo(() => new Set(current ? [current] : []), [current]);
  return (
    <Dialog open={open} onClose={onClose} title={title} actions={<Button onClick={onClose}>Cancel</Button>}>
      {open ? <div className="re-pick"><Photos media={media} pressed={pressed} used={used} onPick={onPick} /></div> : null}
    </Dialog>
  );
}

/**
 * Tick as many as a reel takes. The ticks are the page's own, kept as they are made: where there is
 * nothing to cancel (no `onCancel`), closing it any way at all loses none.
 */
export function Ticks({ open, media, chosen, most = LIMITS.shots.max, least = 0, note, onChange, onDone, onCancel }: {
  open: boolean;
  media: readonly ReelMedia[];
  /** The ones ticked, by their address. */
  chosen: readonly string[];
  most?: number;
  /** With fewer than this, "Done" can't be pressed. */
  least?: number;
  /** Anything more to say of what is here. */
  note?: string;
  onChange(chosen: string[]): void;
  onDone(): void;
  /** A way out that changes nothing: a button for it, and what Escape does. */
  onCancel?(): void;
}) {
  const pressed = useMemo(() => new Set(chosen), [chosen]);
  return (
    <Dialog
      open={open} onClose={onCancel ?? onDone} title="Choose the pictures"
      actions={<>
        {chosen.length ? <TextButton onClick={() => onChange([])}>Untick all</TextButton> : null}
        {onCancel ? <Button onClick={onCancel}>Cancel</Button> : null}
        <Button variant="primary" disabled={chosen.length < least} onClick={onDone}>Done</Button>
      </>}
    >
      {open ? (
        <div className="re-pick re-pick--many">
          <div className="re-ticks"><Status>{ticksLine(chosen.length, most)}</Status>{note ? <p>{note}</p> : null}</div>
          <Photos media={media} pressed={pressed} full={chosen.length >= most} onPick={(m) => onChange(tick(chosen, m.src, media, most))} />
        </div>
      ) : null}
    </Dialog>
  );
}
