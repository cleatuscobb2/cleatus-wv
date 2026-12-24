/**
 * The grammar check's shared core: no imports, so the server, the editor's
 * page script and the tests all use the same code.
 *
 * The check only ever points at a mistake and offers a fix to tap. It never
 * rewrites. That promise rests on one rule, enforced in `locate`: a one-tap fix
 * is offered only when the characters it would replace in the text box are
 * exactly the characters the checker flagged. Anything less certain — a phrase
 * that runs across *emphasis*, an escaped \{ — is still shown, with a way to
 * jump to it, and is fixed by hand.
 *
 * How the pieces fit:
 *
 *   text boxes ──(grammar-extract.ts)──▶ one plain "reading text" + `Seg`s that
 *   say which characters of which box each stretch came from
 *        │
 *        ├─▶ LanguageTool (from the browser)  ─┐
 *        └─▶ Claude (from the server, if set)  ├─▶ `Match`es in the reading text
 *                                              ▼
 *                               `locate` ──▶ `Issue`s in the boxes' own text
 */

export type Kind = 'spelling' | 'grammar' | 'punctuation' | 'name';
export const KINDS: readonly Kind[] = ['spelling', 'grammar', 'punctuation', 'name'];

/** A mistake as a checker reports it: a range of the plain reading text. */
export interface Match {
  offset: number;
  length: number;
  message: string;
  /** The best first. May be empty: the checker sees a problem but not the answer. */
  replacements: string[];
  kind: Kind;
  rule: string;
}

/** Where one stretch of the reading text came from. */
export interface Seg {
  /** Start in the reading text. */
  p: number;
  /** Length in the reading text. */
  n: number;
  /** Which box. */
  f: string;
  /** Start in that box's text. */
  s: number;
  /** Length in that box's text. */
  m: number;
  /** Character for character the same in both, so positions carry straight across. */
  x: boolean;
  /** Inside a quoted attribute (a photo caption): the quote mark that would end it. */
  q?: string;
}

/** A mistake placed in a box's own text. */
export interface Issue {
  id: number;
  field: string;
  start: number;
  end: number;
  /** What the checker flagged, as it reads. */
  text: string;
  message: string;
  replacements: string[];
  kind: Kind;
  rule: string;
  /** The range holds exactly `text`, so a replacement can be applied with one tap. */
  fixable: boolean;
  /** A few words either side, for showing it in a list. */
  before: string;
  after: string;
}

/** A line break inside a paragraph reads as a space. */
const flat = (s: string) => s.replace(/\n/g, ' ');

/** Characters Markdown gives a meaning to. A fix may not bring in one the flagged text didn't have. */
const MARKUP = /[`*_[\]|~]/;

/** Would break the page (or the caption's quotes), or turn words into markup, if dropped into the text. */
const unsafe = (r: string, flagged: string, quote: string) =>
  /[<>{}\\\n\r]/.test(r)
  || (!!quote && r.includes(quote))
  || [...r].some((ch) => MARKUP.test(ch) && !flagged.includes(ch));

/**
 * What stops being words when a line starts with it: `import` and `export`
 * (the page would try to run them and fail to build), a heading, a list, a quote.
 */
const LINE_START = /^(?:(?:import|export)(?=\s|$)|#{1,6}(?=\s|$)|[-+*>](?=\s|$)|\d{1,9}[.)](?=\s|$))/;

const CONTEXT = 48;

/**
 * Place the checker's matches in the boxes' text. Drops a match that touches
 * anything the check doesn't cover (code, the gaps between blocks) or that
 * overlaps one already placed.
 */
export function locate(matches: Match[], text: string, segs: Seg[], sources: Record<string, string>): Issue[] {
  const out: Issue[] = [];
  const sorted = [...matches].sort((a, b) => a.offset - b.offset || b.length - a.length);
  let taken = -1;
  for (const m of sorted) {
    const from = m.offset;
    const to = m.offset + m.length;
    if (!Number.isInteger(from) || !Number.isInteger(to) || to <= from || from < taken || to > text.length) continue;

    const over = segs.filter((g) => g.p < to && g.p + g.n > from);
    if (!over.length) continue;
    const first = over[0];
    const last = over[over.length - 1];
    if (over.some((g) => g.f !== first.f)) continue;
    let covered = first.p <= from && last.p + last.n >= to;
    for (let i = 1; i < over.length; i++) if (over[i].p !== over[i - 1].p + over[i - 1].n) covered = false;
    if (!covered) continue;

    const start = first.x ? first.s + (from - first.p) : first.s;
    const end = last.x ? last.s + (to - last.p) : last.s + last.m;
    const flagged = text.slice(from, to);
    const source = sources[first.f];
    if (source == null || start < 0 || end > source.length || end <= start) continue;

    const here = source.slice(start, end);
    // A backslash just before it is escaping its first character: taking that away would leave the backslash showing.
    const fixable = here.length === flagged.length && flat(here) === flat(flagged) && source[start - 1] !== '\\';
    const q = over.find((g) => g.q)?.q;
    const quote = typeof q === 'string' ? q : q ? '"' : '';
    const lineStart = /^[ \t>]*$/.test(source.slice(source.lastIndexOf('\n', start - 1) + 1, start));
    const rest = source.slice(end, end + 12);
    const replacements = [...new Set(m.replacements.filter((r) => typeof r === 'string'))]
      .filter((r) => r !== flagged && !unsafe(r, flagged, quote) && !(lineStart && LINE_START.test(r + rest)))
      .slice(0, 3);

    // Context stops at the block's edges, which are the blank lines in the reading text.
    const gap = text.lastIndexOf('\n\n', from);
    const blockEnd = text.indexOf('\n\n', to);
    const before = text.slice(Math.max(gap < 0 ? 0 : gap + 2, from - CONTEXT), from);
    const after = text.slice(to, Math.min(blockEnd < 0 ? text.length : blockEnd, to + CONTEXT));

    out.push({
      id: out.length + 1, field: first.f, start, end, text: flagged,
      message: m.message, replacements, kind: m.kind, rule: m.rule, fixable, before: flat(before), after: flat(after),
    });
    taken = to;
  }
  return out;
}

/** True while the box still holds, at the issue's range, the text that was flagged. */
export function stillThere(issue: Pick<Issue, 'start' | 'end' | 'text'>, value: string): boolean {
  const here = value.slice(issue.start, issue.end);
  return here.length === issue.text.length && flat(here) === flat(issue.text);
}

const wordy = (ch: string | undefined) => !!ch && /[\p{L}\p{N}'’]/u.test(ch);

/**
 * Carry ranges across an edit to one box: those before the change stay, those
 * after it move, and those it touched are dropped (they need checking again).
 */
export function shift<T extends { field: string; start: number; end: number }>(items: T[], field: string, before: string, after: string): T[] {
  if (before === after) return items;
  const max = Math.min(before.length, after.length);
  let a = 0;
  while (a < max && before.charCodeAt(a) === after.charCodeAt(a)) a++;
  let b = 0;
  while (b < max - a && before.charCodeAt(before.length - 1 - b) === after.charCodeAt(after.length - 1 - b)) b++;
  const cut = before.length - b; // the change replaced before[a, cut)
  const delta = after.length - before.length;
  return items.flatMap((it) => {
    if (it.field !== field) return [it];
    // Typing a letter right against a flagged word changes the word.
    if (it.end < a || (it.end === a && !wordy(after[a]))) return [it];
    if (it.start > cut || (it.start === cut && !wordy(after[it.start + delta - 1]))) {
      return [{ ...it, start: it.start + delta, end: it.end + delta }];
    }
    return [];
  });
}

/** Stable enough to remember "keep as written" for one spot in one piece of writing. */
export const keyOf = (i: Pick<Issue, 'rule' | 'text' | 'before' | 'after'>) =>
  `${i.rule}|${i.text}|${i.before.slice(-16)}|${i.after.slice(0, 16)}`;

// ---- remembered words --------------------------------------------------------

/** A word as it is remembered: lower case, straight apostrophes. Null if it isn't a word. */
export function keepable(word: unknown): string | null {
  if (typeof word !== 'string') return null;
  const w = word.trim().replace(/[‘’]/g, "'").toLowerCase();
  return w.length > 0 && w.length <= 60 && /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}'.-]*$/u.test(w) ? w : null;
}

/** Only a word the dictionary didn't know can be remembered; a wrong word (their/there) can't. */
export const isDictionary = (rule: string) => /^(MORFOLOGIK_|HUNSPELL_)/.test(rule);

/** Drop the spelling flags for words the owners have said are right. */
export function withoutKept<T extends { kind: Kind; rule: string; text: string }>(items: T[], kept: Iterable<string>): T[] {
  const set = new Set(kept);
  return set.size ? items.filter((i) => !(isDictionary(i.rule) && set.has(keepable(i.text) ?? ''))) : items;
}

// ---- LanguageTool ------------------------------------------------------------

export const LT_URL = 'https://api.languagetool.org/v2/check';
/** The free service takes 20,000 characters a request; stay well inside it. */
export const LT_LIMIT = 15_000;

/** The form fields for one request. */
export const ltForm = (text: string): Record<string, string> => ({ language: 'en-US', level: 'default', text });

/** Split the reading text at block boundaries so each piece fits one request. */
export function chunk(text: string, limit = LT_LIMIT): { text: string; offset: number }[] {
  const out: { text: string; offset: number }[] = [];
  let from = 0;
  while (from < text.length) {
    let to = text.length;
    if (to - from > limit) {
      const blank = text.lastIndexOf('\n\n', from + limit);
      const space = text.lastIndexOf(' ', from + limit);
      to = blank > from ? blank : space > from ? space : from + limit;
    }
    if (text.slice(from, to).trim()) out.push({ text: text.slice(from, to), offset: from });
    from = to;
    while (from < text.length && /\s/.test(text[from])) from++;
  }
  return out;
}

/**
 * What isn't "grammar" for a journal in its writers' own voice: advice on
 * style, and typography the site does for itself (curly quotes, dashes, an
 * ellipsis, runs of spaces).
 */
const SKIP_TYPES = new Set(['style', 'register', 'locale-violation']);
const SKIP_CATEGORIES = new Set([
  'STYLE', 'REDUNDANCY', 'PLAIN_ENGLISH', 'CREATIVE_WRITING', 'REPETITIONS_STYLE', 'WIKIPEDIA', 'GENDER_NEUTRALITY',
  'FALSE_FRIENDS', 'COLLOQUIALISMS', 'TEXT_ANALYSIS', 'AMERICAN_ENGLISH_STYLE', 'BRITISH_ENGLISH',
]);
const SKIP_RULES = new Set([
  'EN_ELLIPSIS', 'ELLIPSIS', 'CONSECUTIVE_SPACES', 'WHITESPACE_RULE', 'EN_QUOTES', 'DASH_RULE',
  'PUNCTUATION_PARAGRAPH_END', 'TYPOGRAPHICAL_APOSTROPHE', 'MULTIPLICATION_SIGN', 'ARROWS',
]);

/**
 * A word the dictionary doesn't know is far more often a place, a person or a
 * dish than a typo when it has a capital mid-sentence, is all capitals, or has
 * letters English doesn't. Those are listed apart so they don't bury the rest.
 */
function nameLike(word: string, text: string, at: number): boolean {
  if (/[^\u0000-\u007f]/.test(word)) return true;
  if (!/^\p{Lu}/u.test(word)) return false;
  if (word.length > 1 && word === word.toUpperCase()) return true;
  let i = at - 1;
  while (i >= 0 && /[ "'“‘(\[]/.test(text[i])) i--;
  const sentenceStart = i < 0 || /[.!?:\n]/.test(text[i]);
  return !sentenceStart;
}

interface LtMatch {
  offset?: unknown;
  length?: unknown;
  message?: unknown;
  replacements?: { value?: unknown }[];
  rule?: { id?: unknown; issueType?: unknown; category?: { id?: unknown } };
}

/** LanguageTool's reply for one piece of the reading text, as matches in the whole of it. */
export function fromLanguageTool(reply: unknown, piece: string, offset = 0): Match[] {
  const list = (reply as { matches?: unknown } | null)?.matches;
  if (!Array.isArray(list)) throw new Error('unexpected reply');
  const out: Match[] = [];
  for (const m of list as LtMatch[]) {
    const at = m?.offset;
    const len = m?.length;
    if (typeof at !== 'number' || typeof len !== 'number' || !Number.isInteger(at) || !Number.isInteger(len)) continue;
    if (at < 0 || len <= 0 || at + len > piece.length) continue;
    const rule = String(m.rule?.id ?? '');
    const category = String(m.rule?.category?.id ?? '');
    const type = String(m.rule?.issueType ?? '');
    if (SKIP_TYPES.has(type) || SKIP_CATEGORIES.has(category) || SKIP_RULES.has(rule)) continue;

    const word = piece.slice(at, at + len);
    const kind: Kind = isDictionary(rule)
      ? (nameLike(word, piece, at) ? 'name' : 'spelling')
      : category === 'PUNCTUATION' || category === 'TYPOGRAPHY' ? 'punctuation' : 'grammar';
    out.push({
      offset: offset + at,
      length: len,
      message: typeof m.message === 'string' && m.message.trim() ? m.message.trim() : 'This may be a mistake.',
      replacements: (Array.isArray(m.replacements) ? m.replacements : []).map((r) => r?.value).filter((v): v is string => typeof v === 'string').slice(0, 5),
      kind,
      rule: rule || 'languagetool',
    });
  }
  return out;
}
