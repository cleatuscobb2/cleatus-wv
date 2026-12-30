/**
 * Turns what's in the editor's boxes into plain reading text for the grammar
 * check, and remembers where every stretch of it came from (grammar-core.ts
 * explains why that matters).
 *
 * An entry's body is MDX, so the checker must not see `**`, `<Photo … />` or a
 * link's address — and a fix must land on the right characters of the source,
 * not of what was read. The parser already knows where each run of text sits;
 * `align` lines a run's decoded text up with its source, character by
 * character, and gives up on the run (no one-tap fix there) the moment it meets
 * something it doesn't recognise.
 */
import type { Root } from 'mdast';
import type { Seg } from './grammar-core.ts';

export interface Field {
  id: string;
  text: string;
  /** An entry or picture body: Markdown plus the site's own components. */
  mdx?: boolean;
}

/** One block of reading text — a paragraph, a heading, a caption, a title. */
export interface Passage {
  text: string;
  /** Where it starts in the reading text. */
  offset: number;
}

export interface Extracted {
  /** Every passage, a blank line between each. */
  text: string;
  segs: Seg[];
  passages: Passage[];
}

/** A stretch of a text run: `n` characters of its value from `v`, `m` characters of source from `s`. */
export interface Run { v: number; n: number; s: number; m: number; x: boolean }

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
};

function entity(ref: string): string | null {
  const body = ref.slice(1, -1);
  if (body[0] !== '#') return ENTITIES[body] ?? null;
  const code = /^#x/i.test(body) ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
  try { return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : null; } catch { return null; }
}

/**
 * Line up a text run's value with source[at, end). Returns stretches that are
 * the same in both (`x`) and stretches that aren't (an `&amp;`), or null when
 * the two can't be reconciled.
 */
export function align(value: string, source: string, at: number, end: number): Run[] | null {
  const runs: Run[] = [];
  let open: Run | null = null;
  const close = () => { if (open) runs.push(open); open = null; };
  let i = at;
  let j = 0;
  while (j < value.length) {
    if (i >= end) return null;
    const c = source[i];
    const v = value[j];

    if (c === '&') {
      const ref = /^&(?:#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/.exec(source.slice(i, Math.min(end, i + 40)))?.[0];
      const decoded = ref ? entity(ref) : null;
      if (ref && decoded && value.startsWith(decoded, j)) {
        close();
        runs.push({ v: j, n: decoded.length, s: i, m: ref.length, x: false });
        i += ref.length;
        j += decoded.length;
        continue;
      }
    }
    if (c === v) {
      open ??= { v: j, n: 0, s: i, m: 0, x: true };
      open.n++;
      open.m++;
      i++;
      j++;
      continue;
    }
    // \{ in the source is { in the text.
    if (c === '\\' && source[i + 1] === v) { close(); i++; continue; }
    // A new line inside a quote or a list: its marker and indent aren't text.
    if (j > 0 && value[j - 1] === '\n' && (c === ' ' || c === '\t' || c === '>')) { close(); i++; continue; }
    // Spaces the parser dropped from the end of a line.
    if (v === '\n' && (c === ' ' || c === '\t')) { close(); i++; continue; }
    return null;
  }
  close();
  return /^[ \t]*$/.test(source.slice(i, end)) ? runs : null;
}

type Node = {
  type: string;
  value?: unknown;
  name?: string | null;
  children?: Node[];
  attributes?: { type: string; name?: string; value?: unknown; position?: Pos }[];
  position?: Pos;
};
type Pos = { start: { offset?: number }; end: { offset?: number } };

/** Pieces of one passage as they are gathered: text, and where it came from (null: not checked). */
type Piece = { text: string; runs: Run[] | null; quote?: string };

/** The runs for one text node, falling back to "somewhere in here" when it can't be lined up. */
export function runsOf(value: string, source: string, at: number, end: number): Run[] {
  return align(value, source, at, end) ?? [{ v: 0, n: value.length, s: at, m: end - at, x: false }];
}

function inline(node: Node, source: string, out: Piece[]) {
  for (const c of node.children ?? []) {
    switch (c.type) {
      case 'text': {
        const value = String(c.value ?? '');
        const a = c.position?.start.offset;
        const b = c.position?.end.offset;
        out.push({ text: value, runs: a == null || b == null ? null : runsOf(value, source, a, b) });
        break;
      }
      case 'break':
        out.push({ text: ' ', runs: null });
        break;
      case 'inlineCode':
        out.push({ text: String(c.value ?? ''), runs: null });
        break;
      case 'emphasis':
      case 'strong':
      case 'delete':
      case 'link':
      case 'linkReference':
      case 'mdxJsxTextElement':
        inline(c, source, out);
        break;
      // Images, footnote marks, {expressions}: nothing to read.
    }
  }
}

/** A string attribute's text, where it sits between its quotes (null runs: can't tell), and which quote mark it uses. */
export function attributeRuns(node: unknown, name: string, source: string): { value: string; runs: Run[] | null; quote: string } | null {
  const a = (node as Node).attributes?.find((x) => x.type === 'mdxJsxAttribute' && x.name === name);
  const from = a?.position?.start.offset;
  const to = a?.position?.end.offset;
  if (!a || typeof a.value !== 'string' || !a.value.trim()) return null;
  if (from == null || to == null) return { value: a.value, runs: null, quote: '"' };
  const head = /^[^\s=]+\s*=\s*["']/.exec(source.slice(from, to))?.[0];
  return { value: a.value, runs: head ? runsOf(a.value, source, from + head.length, to - 1) : null, quote: head?.slice(-1) ?? '"' };
}

function attribute(node: Node, name: string, source: string): Piece | null {
  const a = attributeRuns(node, name, source);
  return a && { text: a.value, runs: a.runs, quote: a.quote };
}

function blocks(node: Node, source: string, out: Piece[][]) {
  for (const c of node.children ?? []) {
    switch (c.type) {
      case 'paragraph':
      case 'heading':
      case 'tableCell': {
        const pieces: Piece[] = [];
        inline(c, source, pieces);
        out.push(pieces);
        break;
      }
      case 'mdxJsxFlowElement': {
        const caption = c.name === 'Photo' || c.name === 'Video' ? attribute(c, 'caption', source) : null;
        if (caption) out.push([caption]);
        blocks(c, source, out);
        break;
      }
      case 'code':
      case 'html':
      case 'yaml':
      case 'definition':
      case 'mdxjsEsm':
      case 'mdxFlowExpression':
        break;
      default:
        blocks(c, source, out);
    }
  }
}

/** A plain box: each line is its own passage, exactly as typed. */
function plainBlocks(text: string): Piece[][] {
  const out: Piece[][] = [];
  let at = 0;
  for (const line of text.split('\n')) {
    if (line.trim()) out.push([{ text: line, runs: [{ v: 0, n: line.length, s: at, m: line.length, x: true }] }]);
    at += line.length + 1;
  }
  return out;
}

/**
 * The reading text for these boxes. `trees` holds the parsed body for each MDX
 * box (from mdx.ts's checkBody); an MDX box without one is left out — it has a
 * problem that must be fixed before it can be read at all.
 */
export function extract(fields: Field[], trees: Record<string, Root | undefined>): Extracted {
  let text = '';
  const segs: Seg[] = [];
  const passages: Passage[] = [];

  for (const field of fields) {
    let found: Piece[][];
    if (field.mdx) {
      const tree = trees[field.id];
      if (!tree) continue;
      found = [];
      blocks(tree as unknown as Node, field.text, found);
    } else {
      found = plainBlocks(field.text);
    }

    for (const pieces of found) {
      const body = pieces.map((p) => p.text).join('');
      if (!/[\p{L}\p{N}]/u.test(body)) continue;
      if (text) text += '\n\n';
      const offset = text.length;
      let at = offset;
      for (const piece of pieces) {
        for (const r of piece.runs ?? []) {
          segs.push({ p: at + r.v, n: r.n, f: field.id, s: r.s, m: r.m, x: r.x, ...(piece.quote ? { q: piece.quote } : {}) });
        }
        at += piece.text.length;
      }
      const flatBody = body.replace(/\n/g, ' ');
      text += flatBody;
      passages.push({ text: flatBody, offset });
    }
  }
  return { text, segs, passages };
}
