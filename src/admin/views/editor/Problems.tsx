/**
 * What is wrong with a text, as the server's check found it: one line each, with a button that
 * puts the cursor on the line it is about. A problem that is about no one line (`line: null`)
 * is plain text, with nothing to press.
 *
 *   <Problems id="story-problems" problems={problems} failed={checkFailed ? 'Couldn’t check the text just now — it will try again as you type.' : null}
 *     onJump={(line) => jumpToLine(bodyRef.current!, line)} />
 *   <TextArea aria-describedby="story-problems" ... />
 */
import { lineRange } from './diff.ts';

export interface Problem { line: number | null; message: string }

export function Problems({ id, problems, failed, live = true, onJump }: {
  /** For the text box's aria-describedby. */
  id?: string;
  problems: Problem[];
  /** Said in place of the list when the check itself couldn't run. */
  failed?: string | null;
  /** Read out politely as it changes (the default). False for a list that was never announced, such as each update's own on the picture page. */
  live?: boolean;
  /** A "Line N" button was pressed. */
  onJump(line: number): void;
}) {
  return (
    <ul className="ed-problems" id={id} aria-live={live ? 'polite' : undefined}>
      {failed ? <li>{failed}</li> : problems.map((p, i) => (
        <li key={`${i}:${p.line}:${p.message}`}>
          {p.line != null ? <><button type="button" onClick={() => onJump(p.line!)}>Line {p.line}</button>{' '}</> : null}
          {p.message}
        </li>
      ))}
    </ul>
  );
}

/** Selects a line of a text box and scrolls it into view, a few lines from the top. */
export function jumpToLine(box: HTMLTextAreaElement, line: number) {
  const { start, end } = lineRange(box.value, line);
  box.focus();
  box.setSelectionRange(start, end);
  const lh = parseFloat(getComputedStyle(box).lineHeight) || 20;
  box.scrollTop = Math.max(0, (line - 4) * lh);
}
