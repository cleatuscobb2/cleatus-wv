/**
 * What changed in a piece of writing, as blocks a page can draw as text: unchanged lines for
 * context, a count where more of them were left out, and the changes themselves. An edit (lines
 * removed and others put in their place) is marked word by word.
 *
 * ReviewDialog.tsx draws these as elements; nothing here, or there, builds HTML.
 */
import { diffLines, diffWordsWithSpace } from 'diff';

/** A text as it is compared and saved: one kind of line ending, no trailing space, one newline at the end. */
export const norm = (s: string) => `${s.replace(/\r\n/g, '\n').replace(/\s+$/, '')}\n`;

export interface DiffWord { text: string; added?: boolean; removed?: boolean }
export type DiffBlock =
  | { kind: 'context'; lines: string[] }
  | { kind: 'gap'; count: number }
  | { kind: 'edit'; words: DiffWord[] }
  | { kind: 'added'; text: string }
  | { kind: 'removed'; text: string };

export function diffBlocks(a: string, b: string): DiffBlock[] {
  const parts = diffLines(norm(a), norm(b));
  const out: DiffBlock[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p.added && !p.removed) {
      // Keep two lines of context either side of each change.
      const lines = p.value.replace(/\n$/, '').split('\n');
      if (lines.length > 5) {
        const head = i > 0 ? lines.slice(0, 2) : [];
        const tail = i < parts.length - 1 ? lines.slice(-2) : [];
        if (head.length) out.push({ kind: 'context', lines: head });
        out.push({ kind: 'gap', count: lines.length - head.length - tail.length });
        if (tail.length) out.push({ kind: 'context', lines: tail });
      } else {
        out.push({ kind: 'context', lines });
      }
      continue;
    }
    // A removed block followed by an added one is an edit: mark the words.
    const next = parts[i + 1];
    if (p.removed && next?.added) {
      out.push({
        kind: 'edit',
        words: diffWordsWithSpace(p.value, next.value).map((w) => ({
          text: w.value, ...(w.added ? { added: true } : {}), ...(w.removed ? { removed: true } : {}),
        })),
      });
      i++;
      continue;
    }
    out.push(p.added ? { kind: 'added', text: p.value } : { kind: 'removed', text: p.value });
  }
  return out;
}

/** One thing that changed and is not the text itself: a line in the review before a save. */
export interface Change {
  /** What it is: "Title", "Tags", "Where". */
  label: string;
  /** What it was. Leave out for something new. */
  was?: string;
  /** What it is now. */
  now?: string;
  /** Words that are neither old nor new: "Draft — kept off the site". */
  plain?: string;
  /** Plain words after `now`: "at /trip/slug/". */
  after?: string;
  /** More facts on the line, each its own item: dates, countries. */
  facts?: string[];
  /** Small pictures under the line (addresses the browser can show). */
  thumbs?: string[];
}

/** What the grammar check has to say before a save: a nudge, never a gate. `action` is the button's words, if there is something to do. */
export function grammarNudge(g: { checked: 'never' | 'stale' | 'fresh'; open: number }): { text: string; action: string | null } {
  if (g.checked === 'fresh' && !g.open) return { text: 'Grammar checked.', action: null };
  return {
    text: g.checked === 'never' ? 'The grammar hasn’t been checked.'
      : g.checked === 'stale' ? 'The text has changed since the grammar was checked.'
      : `${g.open} grammar ${g.open === 1 ? 'suggestion is' : 'suggestions are'} still open.`,
    action: g.checked === 'fresh' ? 'Look at them' : 'Check it first',
  };
}

/** Where a line starts in a text, and how long it is: for putting the cursor on a problem's line. */
export function lineRange(value: string, line: number): { start: number; end: number } {
  const lines = value.split('\n');
  const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
  return { start, end: start + (lines[line - 1]?.length ?? 0) };
}
