/**
 * One shot: its photo with the point to keep in view, how long it stands, its words, and how it
 * comes in. Everything here works by a tap and by the keyboard.
 */
import { useEffect, useRef, useState } from 'react';
import type { MouseEvent, KeyboardEvent, PointerEvent, Ref } from 'react';
import { JOINS, LIMITS, latestStart, type Join, type Part, type ReelMedia, type Shape, type Shot } from '../../reel.ts';
import { Button, Check, Field, Panel, Segmented, TextButton, TextInput } from '../../ui/index.ts';
import { clock } from '../../video-rules.ts';
import { cropOf, type Problem } from './reel-form.ts';

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const share = (n: number) => Math.round(n * 1000) / 1000;
const percent = (n: number) => Math.round(n * 100);

/**
 * The photo, with a ring on the point to keep in view and the part each screen shows left bright.
 * A tap sets the point. For the keyboard it is two sliders laid over the photo, unseen: the arrows
 * move the point both ways from either, and a screen reader hears each as what it is.
 */
function FocusPad({ shot, from, shape, part, onFocus, onLength }: {
  shot: Shot;
  /** The second of its video the shot starts from: the video stands there. */
  from: number;
  shape: Shape;
  /** The part of the photo there is to show, beside a flight. */
  part: Part | null;
  onFocus(focus: [number, number]): void;
  /** How long the video is, once that is known. */
  onLength(secs: number): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const [ratio, setRatio] = useState<number | null>(null);
  const [x, y] = shot.focus;

  useEffect(() => { if (film.current && film.current.readyState > 0) film.current.currentTime = from; }, [from]);

  function put(e: MouseEvent | PointerEvent) {
    const r = box.current!.getBoundingClientRect();
    onFocus([share(clamp((e.clientX - r.left) / r.width)), share(clamp((e.clientY - r.top) / r.height))]);
  }
  function arrows(e: KeyboardEvent) {
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0];
    if (!dx && !dy) return;
    e.preventDefault();
    onFocus([share(clamp(x + dx * 0.04)), share(clamp(y + dy * 0.04))]);
  }

  const crop = ratio && !shot.whole ? cropOf(ratio, shape, shot.focus, part) : null;
  return (
    <div
      ref={box} className="re-pad" role="group" aria-labelledby="re-pad-l" aria-describedby="re-pad-h" onClick={put} onKeyDown={arrows}
      // A mouse can drag the point too. A finger can't: a drag there is the page being scrolled.
      onPointerMove={(e) => { if (e.pointerType === 'mouse' && e.buttons === 1) put(e); }}
    >
      {shot.video ? (
        <video
          ref={film} src={shot.video} poster={shot.src} muted playsInline preload="metadata"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            setRatio(v.videoWidth / v.videoHeight);
            if (Number.isFinite(v.duration)) onLength(v.duration);
            v.currentTime = from;
          }}
        />
      ) : (
        <img src={shot.src} alt="" draggable={false} onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
      )}
      {crop ? (
        <span className="re-pad__crop" aria-hidden="true" style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }} />
      ) : null}
      <span className="re-pad__point" aria-hidden="true" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} />
      <input
        type="range" className="re-pad__slide" min={0} max={100} value={percent(x)} aria-label="Point to keep in view, across" aria-valuetext={`${percent(x)}% across`}
        onChange={(e) => onFocus([Number(e.target.value) / 100, y])}
      />
      <input
        type="range" className="re-pad__slide" tabIndex={-1} min={0} max={100} value={percent(y)} aria-label="Point to keep in view, down" aria-valuetext={`${percent(y)}% down`}
        onChange={(e) => onFocus([x, Number(e.target.value) / 100])}
      />
    </div>
  );
}

/** A slider with its reading beside its name. `onDone` is told when they let go of it. */
function Slide({ label, reading, said, onValue, onDone, ...range }: {
  label: string; reading: string; said: string; min: number; max: number; step: number; value: number;
  onValue(n: number): void; onDone(): void;
}) {
  return (
    <label className="ad-field re-slide">
      <span className="ad-label">{label} <span className="mono">{reading}</span></span>
      <input
        type="range" {...range} aria-label={label} aria-valuetext={said}
        onChange={(e) => onValue(Number(e.target.value))} onPointerUp={onDone} onKeyUp={(e) => { if (e.key !== 'Tab') onDone(); }}
      />
    </label>
  );
}

export function ShotPanel({
  shot, media, at, count, shape, seen, canFly, part, titled, canRemove, found, earlier, later,
  onChange, onPlay, onJoin, onMove, onSwap, onRemove, onTitle,
}: {
  shot: Shot;
  /** What it was made from; undefined when the trip no longer has it. */
  media: ReelMedia | undefined;
  /** Its place in the reel, from 0. */
  at: number;
  count: number;
  shape: Shape;
  /** How many seconds of it are seen, the joins either side with them. */
  seen: number;
  /** There is an AI flight to it from the shot before. */
  canFly: boolean;
  /** The part of its photo it keeps to beside a flight; null for the whole of it. */
  part: Part | null;
  /** The trip's title is over it instead of its own words. */
  titled: boolean;
  canRemove: boolean;
  /** What is wrong with this shot. */
  found: readonly Problem[];
  earlier: Ref<HTMLButtonElement>;
  later: Ref<HTMLButtonElement>;
  onChange(part: Partial<Shot>): void;
  /** Play just this shot, to see what a change did. */
  onPlay(): void;
  onJoin(join: Join): void;
  onMove(by: -1 | 1): void;
  onSwap(): void;
  onRemove(): void;
  onTitle(): void;
}) {
  const [length, setLength] = useState<{ video: string; secs: number } | null>(null);
  const wrong = (part: Problem['part']) => found.find((p) => p.part === part)?.text;
  const what = shot.video ? 'video' : 'photo';
  const known = length && length.video === shot.video ? length.secs : null;
  const latest = known ? latestStart(known, seen) : 0;
  const start = known ? Math.min(shot.from ?? 0, latest) : shot.from ?? 0;
  const gone = wrong('photo');

  return (
    <Panel
      id="re-shot" className="re-shot" title={`Shot ${at + 1}`} count={`of ${count}`}
      note={media ? <>{media.title}</> : undefined}
    >
      <div className="re-acts">
        <Button ref={earlier} disabled={at === 0} onClick={() => onMove(-1)} aria-label="Move this shot earlier">‹ Earlier</Button>
        <Button ref={later} disabled={at === count - 1} onClick={() => onMove(1)} aria-label="Move this shot later">Later ›</Button>
        <Button onClick={onSwap}>Change {what}</Button>
        <Button variant="danger" disabled={!canRemove} onClick={onRemove} aria-describedby={canRemove ? undefined : 're-least'}>Remove</Button>
      </div>
      {canRemove ? null : <p className="ad-hint" id="re-least">A reel needs at least {LIMITS.shots.min} shots. Add one before you remove this.</p>}
      {gone ? <p className="re-bad" role="alert">{gone}</p> : null}

      {gone ? null : (
        <div className="re-shot__cols">
          <div className="re-shot__pic">
            <span className="ad-label" id="re-pad-l">Tap what should stay in view</span>
            <p className="ad-hint re-shot__hint" id="re-pad-h">The words keep clear of it.</p>
            <FocusPad key={shot.video ?? shot.src} shot={shot} from={start} shape={shape} part={part} onFocus={(focus) => onChange({ focus })} onLength={(secs) => setLength({ video: shot.video!, secs })} />
            <Check label={`Show the whole ${what}`} checked={shot.whole} onChange={(e) => onChange({ whole: e.target.checked })} />
            {shot.whole ? <p className="ad-hint re-shot__hint">Where its shape isn’t the screen’s, it stands on a soft copy of itself.</p> : null}
            {shot.video ? (
              latest > 0 ? (
                <Slide
                  label="Starts at" reading={clock(start)} said={`${start} seconds in`} min={0} max={latest} step={0.1} value={start}
                  onValue={(from) => onChange({ from })} onDone={onPlay}
                />
              ) : known ? <p className="ad-hint">The video is as long as this shot, so it starts at its beginning.</p> : null
            ) : null}
          </div>

          <div className="re-shot__say">
            {titled ? (
              <p className="re-titled">
                {at === 0 ? 'The first shot' : 'The last shot'} has the title over it, so it shows no place or date.{' '}
                <TextButton onClick={onTitle}>Change the title</TextButton>
              </p>
            ) : (
              <div className="re-words">
                <Field label="Place" hint={wrong('words') ? <span className="re-bad">{wrong('words')}</span> : null}>
                  <TextInput value={shot.words} maxLength={LIMITS.words} aria-invalid={!!wrong('words')} autoComplete="off" onChange={(e) => onChange({ words: e.target.value })} />
                </Field>
                <Field label="Date" hint={wrong('small') ? <span className="re-bad">{wrong('small')}</span> : null}>
                  <TextInput value={shot.small} maxLength={LIMITS.small} aria-invalid={!!wrong('small')} autoComplete="off" onChange={(e) => onChange({ small: e.target.value })} />
                </Field>
              </div>
            )}
            <Slide
              label="On the screen for" reading={`${shot.secs.toFixed(1)} s`} said={`${shot.secs} seconds`} min={LIMITS.secs.min} max={LIMITS.secs.max} step={0.1} value={shot.secs}
              onValue={(secs) => onChange({ secs })} onDone={onPlay}
            />
            <div className="ad-field">
              <span className="ad-label">How it comes in</span>
              {at ? (
                <>
                  <Segmented label="How it comes in" choices={JOINS.filter((j) => j.value !== 'fly' || canFly)} value={shot.join} onChange={onJoin} />
                  {shot.join === 'fly' ? <p className="ad-hint">AI made this flight from the two photos. The trip’s page says so, under the reel.</p>
                    : canFly ? <p className="ad-hint">There is an AI flight from the photo before to this one: choose Fly.</p> : null}
                </>
              ) : <p className="ad-hint re-first">The reel comes round to its first shot with a fade.</p>}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}
