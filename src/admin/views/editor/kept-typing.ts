/**
 * Keeps what a text box held before React took the page over.
 *
 * An admin page arrives as HTML and can be typed in at once; the script that makes it a React
 * page comes later, seconds later on hotel Wi-Fi. A browser also puts back what a box held when
 * it brings a tab back (a phone does, after a look at the maps app). React leaves all of that
 * alone in an <input>, a tick box and a <select>. Not in a <textarea> that arrived with text in
 * it: as React takes the page over (react-dom 19's `initTextarea`) it sets the box back to the
 * text the server sent, and the typing is gone without a word. The old pages, plain scripts,
 * never did that. An empty textarea (a new entry) is left alone.
 *
 * A ref cannot help: refs exist only after the box has been set back. So the box is read by its
 * id during the first render, which comes before that, and what it held is written back as the
 * page mounts. That read is the one place an admin view finds an element by its id.
 *
 *   const bodyRef = useRef<HTMLTextAreaElement>(null);
 *   useKeptTyping(bodyRef, 'ee-body', () => schedulePreview());
 *   ...
 *   <TextArea ref={bodyRef} id="ee-body" defaultValue={body} />
 *
 * `onRestored` is called (once, as the page mounts) only when something was put back; the page
 * then treats the text as typed. A box whose text is in state: `useKeptTyping(ref, id, setText)`.
 * Call it in the component that draws the box, or one above it, and before the effects that
 * read the box. It reads only while the page is first being taken over: a box made later, in
 * the browser, has nothing from before. (So it counts on one view to a page, as the admin has.)
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

type Box = HTMLTextAreaElement | HTMLInputElement;

/** The page's first commit has happened: every box is React's now, and nothing more is read. */
let taken = false;
/** First reads, by id, until then: a render React has to start again must not read a box it has already set back. */
const held = new Map<string, string>();

function typedBefore(id: string): string | null {
  if (taken || typeof document === 'undefined') return null;
  const first = held.get(id);
  if (first !== undefined) return first;
  const box = document.getElementById(id);
  if (!(box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement)) return null;
  held.set(id, box.value);
  return box.value;
}

export function useKeptTyping(box: RefObject<Box | null>, id: string, onRestored?: (text: string) => void): void {
  const [early] = useState(() => typedBefore(id));
  const then = useRef(onRestored);
  then.current = onRestored;
  useLayoutEffect(() => {
    taken = true;
    held.clear();
    const el = box.current;
    if (!el || early == null || el.value === early) return;
    el.value = early;
    then.current?.(early);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the page mounts
  }, []);
}
