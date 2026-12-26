/**
 * The picture's photographs and videos (each video shown as its still), in the order the page will show them: the first is the cover.
 * Each has its caption, and buttons to move it up or down or take it off the list.
 *
 * After a move or a removal the keyboard stays on the button that was pressed, at the photo's
 * new place (`take`); PictureEditor.tsx works out which button that is.
 */
import { useEffect, useRef } from 'react';
import { clock } from '../../video-rules.ts';
import { Badge, Button, Field, TextInput } from '../../ui/index.ts';
import type { PhotoAct, PhotoRow } from '../picture-form.ts';

/** Which button of which row takes the keyboard next. A new object each time, so the same button can be asked twice. */
export interface FocusPlan { act: PhotoAct; index: number }

function Photo({ photo: p, index: i, last, take, holdCaption, onCaption, onMove, onRemove }: {
  photo: PhotoRow;
  index: number;
  last: boolean;
  take: FocusPlan | null;
  holdCaption(key: number, box: HTMLInputElement | null): void;
  onCaption(key: number, value: string): void;
  onMove(act: 'up' | 'down', index: number): void;
  onRemove(index: number): void;
}) {
  const up = useRef<HTMLButtonElement>(null);
  const down = useRef<HTMLButtonElement>(null);
  const remove = useRef<HTMLButtonElement>(null);
  const what = `${p.video ? 'video' : 'photo'} ${i + 1}`;
  useEffect(() => {
    if (take) (take.act === 'up' ? up : take.act === 'down' ? down : remove).current?.focus();
  }, [take]);

  return (
    <li className="pe-photo">
      <img src={p.url} alt="" width={p.w} height={p.h} />
      <div className="pe-photo__body">
        <p className="pe-photo__name">
          <span className="mono">{p.name}</span>
          {p.video ? <Badge>Video, <span className="mono">{clock(p.video.secs)}</span></Badge> : null}
          {i === 0 ? <Badge>Cover</Badge> : null}
          {p.token ? <Badge tone="warn">Not saved yet</Badge> : null}
          {p.video?.soundLost ? <span className="pe-photo__quiet">without its sound</span> : null}
        </p>
        {/* The grammar check reads and rewrites this box itself, so it keeps its own text and reports it. */}
        <Field label="Caption" optional>
          <TextInput
            ref={(box) => holdCaption(p.key, box)} maxLength={300} defaultValue={p.caption}
            onInput={(e) => onCaption(p.key, e.currentTarget.value)}
          />
        </Field>
      </div>
      <div className="pe-photo__tools">
        <Button ref={up} aria-label={`Move ${what} up`} disabled={i === 0} onClick={() => onMove('up', i)}>↑</Button>
        <Button ref={down} aria-label={`Move ${what} down`} disabled={last} onClick={() => onMove('down', i)}>↓</Button>
        <Button ref={remove} aria-label={`Remove ${what}`} onClick={() => onRemove(i)}>Remove</Button>
      </div>
    </li>
  );
}

export function PhotoList({ photos, take, holdCaption, onCaption, onMove, onRemove }: {
  photos: PhotoRow[];
  take: FocusPlan | null;
  /** Each caption box as it comes and goes, by its photo's key: the grammar check reads them. */
  holdCaption(key: number, box: HTMLInputElement | null): void;
  onCaption(key: number, value: string): void;
  onMove(act: 'up' | 'down', index: number): void;
  onRemove(index: number): void;
}) {
  return (
    <ol className="pe-photolist">
      {photos.map((p, i) => (
        <Photo
          key={p.key} photo={p} index={i} last={i === photos.length - 1} take={take && take.index === i ? take : null}
          holdCaption={holdCaption} onCaption={onCaption} onMove={onMove} onRemove={onRemove}
        />
      ))}
    </ol>
  );
}
