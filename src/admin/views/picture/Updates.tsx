/**
 * The picture's updates: dated notes added later, each with its own date, text and the problems
 * the server's check found in it. The page shows them oldest first; here they stay in the order
 * they were added until a save puts them in date order.
 */
import { useRef } from 'react';
import { Button, Field, TextArea, TextInput } from '../../ui/index.ts';
import { Problems, useKeptTyping } from '../editor/index.ts';
import { UPDATE_UNCHECKED, type UpdateRow } from '../picture-form.ts';

interface Handlers {
  /** Each text box and date box as it comes and goes, by its update's id. */
  holdText(id: number, box: HTMLTextAreaElement | null): void;
  holdDate(id: number, box: HTMLInputElement | null): void;
  onDate(id: number, value: string): void;
  onText(id: number, value: string): void;
  onRemove(id: number): void;
  /** A "Line N" button under an update was pressed. */
  onJump(id: number, line: number): void;
}

/** One update. A component of its own so that its text box can keep what was typed early (below). */
function Update({ update: u, index: i, holdText, holdDate, onDate, onText, onRemove, onJump }: { update: UpdateRow; index: number } & Handlers) {
  const box = useRef<HTMLTextAreaElement>(null);
  const boxId = `pe-update-${u.id}`;
  // A saved update arrives with its text, and React sets such a box back to it as it takes the
  // page over: this puts back what was typed into it before then. PictureEditor.tsx reads the
  // box as the page mounts, and takes what it finds there as typed. An update added later in
  // the browser has nothing from before, and nothing is read for it.
  const kept = useKeptTyping(box, boxId);
  return (
    <li className="pe-update">
      <div className="pe-update__bar">
        <Field label="Date">
          <TextInput ref={(el) => holdDate(u.id, el)} type="date" required value={u.date} onChange={(e) => onDate(u.id, e.target.value)} />
        </Field>
        <Button aria-label={`Remove update ${i + 1}`} onClick={() => onRemove(u.id)}>Remove</Button>
      </div>
      {/* The grammar check reads and rewrites this box itself, so it keeps its own text and reports it. */}
      <TextArea
        ref={(el) => { box.current = el; holdText(u.id, el); }} id={boxId} className="pe-uptext" maxLength={20000} spellCheck
        aria-label={`Update ${i + 1}`} defaultValue={kept ?? u.text} onInput={(e) => onText(u.id, e.currentTarget.value)}
      />
      <Problems
        live={false} problems={u.problems} failed={u.failed ? UPDATE_UNCHECKED : null}
        onJump={(line) => onJump(u.id, line)}
      />
    </li>
  );
}

export function UpdateList({ updates, ...handlers }: { updates: UpdateRow[] } & Handlers) {
  return (
    <ol className="pe-uplist">
      {updates.map((u, i) => <Update key={u.id} update={u} index={i} {...handlers} />)}
    </ol>
  );
}
