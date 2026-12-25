/**
 * Keeps what a text box held before React took the page over.
 *
 * An admin page arrives as HTML and can be typed in at once; the script that makes it a React
 * page comes later, seconds later on hotel Wi-Fi. A browser also puts back what a box held when
 * it brings a tab back (a phone does, after a look at the maps app). React leaves all of that
 * alone in an <input>, a tick box and a <select>. Not in a <textarea> that arrived with text in
 * it: as React takes the page over (react-dom 19's `initTextarea`) it sets the box to the text
 * it was told to start with, and the typing is gone without a word. The old pages, plain
 * scripts, never did that. An empty textarea (a new entry) is left alone.
 *
 * A ref cannot help: refs exist only after the box has been set. So the box is read by its id
 * during the first render, which comes before that, and what it held is handed back to be the
 * text the box starts with. React then sets the box to the text it already holds, which changes
 * nothing: the cursor stays where they are typing. That read is the one place an admin view
 * finds an element by its id.
 *
 *   const bodyRef = useRef<HTMLTextAreaElement>(null);
 *   const typed = useKeptTyping(bodyRef, 'ee-body', () => schedulePreview());
 *   ...
 *   <TextArea ref={bodyRef} id="ee-body" defaultValue={typed ?? body} />
 *
 * A box nobody has typed in yet needs one thing more. React also sets its starting text, and for
 * a box the browser still counts as untouched that empties and refills it, which sends a cursor
 * they have just placed back to the start. So at that first look the box is given its own text,
 * which changes nothing they can see and makes it count as typed in.
 *
 * Two things are caught behind that. A key pressed between that first look and React's setting
 * of the box is heard (an `input` listener, until the page mounts), and a box that does not
 * hold the last text heard as the page mounts is given it, with the cursor and the scroll put
 * back where they were: a value written from a script sends the cursor to the end.
 *
 * `onRestored` is called (once, as the page mounts) only when the box held something other than
 * the server sent; the page then treats the text as typed. Call the hook in the component that
 * draws the box, or one above it, and before the effects that read the box. It reads only while
 * the page is first being taken over: a box made later, in the browser, has nothing from before
 * and gets `undefined`. (So it counts on one view to a page, as the admin has.)
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

type Box = HTMLTextAreaElement | HTMLInputElement;

/** What a box held when it was last heard from: at the first look, then after each key until the page mounts. */
interface Early {
  text: string;
  /** What the server sent in it. */
  sent: string;
  /** Where the cursor was, and how far the box was scrolled. No cursor for a box that has none (a date). */
  start: number | null;
  end: number | null;
  dir: 'forward' | 'backward' | 'none';
  top: number;
  /** Stops listening. */
  stop(): void;
}

/** The page's first commit has happened: every box is React's now, and nothing more is read. */
let taken = false;
/** First looks, by id, until then: a render React has to start again goes by the same look. */
const held = new Map<string, Early>();

function note(box: Box, into: Early) {
  into.text = box.value;
  into.top = box.scrollTop;
  try {
    into.start = box.selectionStart;
    into.end = box.selectionEnd;
    into.dir = box.selectionDirection ?? 'none';
  } catch { into.start = into.end = null; }
}

function typedBefore(id: string): Early | null {
  if (taken || typeof document === 'undefined') return null;
  const first = held.get(id);
  if (first) return first;
  const box = document.getElementById(id);
  if (!(box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement)) return null;
  const early: Early = { text: '', sent: box.defaultValue, start: null, end: null, dir: 'none', top: 0, stop: () => box.removeEventListener('input', hear) };
  const hear = () => note(box, early);
  note(box, early);
  if (box instanceof HTMLTextAreaElement) {
    // Its own text: nothing changes, but from here on the browser treats it as typed in (see above).
    box.value = early.text;
    // No browser known moves the cursor for that; one that did would have it put straight back.
    if (early.start != null && early.end != null && (box.selectionStart !== early.start || box.selectionEnd !== early.end)) {
      try { box.setSelectionRange(early.start, early.end, early.dir); } catch { /* nothing to place */ }
    }
  }
  box.addEventListener('input', hear);
  held.set(id, early);
  return early;
}

/** Returns the text to start the box with (its `defaultValue`), when it held any before React did. */
export function useKeptTyping(box: RefObject<Box | null>, id: string, onRestored?: (text: string) => void): string | undefined {
  const [early] = useState(() => typedBefore(id));
  // The text as first read: what React is given to start the box with, the same on every render.
  const [first] = useState(() => early?.text);
  const then = useRef(onRestored);
  then.current = onRestored;
  useLayoutEffect(() => {
    taken = true;
    held.clear();
    if (!early) return;
    early.stop();
    const el = box.current;
    if (!el) return;
    if (el.value !== early.text) {
      const here = el.ownerDocument.activeElement === el;
      el.value = early.text;
      // Only where they are typing: a cursor is not put into a box they are not in.
      if (here && early.start != null && early.end != null) {
        try { el.setSelectionRange(early.start, early.end, early.dir); } catch { /* a box with no cursor to place */ }
      }
      el.scrollTop = early.top;
    }
    if (early.text !== early.sent) then.current?.(early.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the page mounts
  }, []);
  return first;
}
