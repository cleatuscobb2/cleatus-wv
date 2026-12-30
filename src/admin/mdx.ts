/**
 * The prose editor's safety net (ADMIN-PLAN.md §4, `/admin/entry`).
 *
 * MDX is more than Markdown: `{…}` runs JavaScript when the site builds, and the
 * build can see the site's secrets. A stray `<` or `{` also fails the build —
 * and one broken entry stops every deploy, not just its own page. So an edited
 * body is parsed with the same parser the build uses, and only what the 295
 * entries actually use is allowed: Markdown, plus four components with plain
 * text attributes. No expressions, no imports, no raw HTML.
 *
 * The editor never shows the `import` line; it is written back automatically
 * for whichever components the body uses.
 */
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMdx from 'remark-mdx';
import remarkGfm from 'remark-gfm';
import remarkSmartypants from 'remark-smartypants';
import { toHast, type State } from 'mdast-util-to-hast';
import { toHtml } from 'hast-util-to-html';
import type { Root, RootContent } from 'mdast';
import type { Element, ElementContent } from 'hast';
import { attributeRuns, runsOf, type Run } from './grammar-extract.ts';

interface Attr {
  required?: boolean;
  oneOf?: string[];
  /** Must be a path under /photos/. */
  photo?: boolean;
  /** Must be a video's still, as the editor names them: the video's own files are found from it (video-rules.ts). */
  still?: boolean;
}
interface Spec {
  importLine: string;
  attrs: Record<string, Attr>;
  children: boolean;
}

/** Order here is the order import lines are written in. */
export const COMPONENTS: Record<string, Spec> = {
  Photo: {
    importLine: "import Photo from '../../../components/Photo.astro';",
    attrs: { src: { required: true, photo: true }, alt: {}, caption: {}, size: { oneOf: ['small', 'medium', 'text', 'wide', 'full'] } },
    children: false,
  },
  Video: {
    importLine: "import Video from '../../../components/Video.astro';",
    attrs: { src: { required: true, still: true }, caption: {}, size: { oneOf: ['small', 'medium', 'text', 'wide', 'full'] } },
    children: false,
  },
  PullQuote: {
    importLine: "import PullQuote from '../../../components/PullQuote.astro';",
    attrs: { attribution: {} },
    children: true,
  },
  Aside: {
    importLine: "import Aside from '../../../components/Aside.astro';",
    attrs: { term: { required: true } },
    children: true,
  },
};

export interface Problem {
  line: number | null;
  message: string;
}

const processor = unified().use(remarkParse).use(remarkMdx).use(remarkGfm);
/**
 * Relative links are fine; anything with a scheme must be http(s) or mailto.
 * Whitespace and control characters are dropped first because browsers ignore
 * them inside a scheme — `java\tscript:` still runs.
 */
function safeUrl(url: string): boolean {
  const u = url.replace(/[\u0000- \u007f]/g, '');
  const scheme = u.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
  return !scheme || scheme === 'http' || scheme === 'https' || scheme === 'mailto';
}
const PHOTO = /^\/photos\/[^\s"'<>\\]+$/;
const STILL = /^\/photos\/[a-z0-9-]+\/[a-z0-9-]+\/\d{2,3}-[a-z0-9][a-z0-9-]*\.jpg$/;

type AnyNode = RootContent & {
  name?: string | null;
  attributes?: { type: string; name?: string; value?: unknown }[];
  children?: AnyNode[];
  url?: string;
  position?: { start: { line: number } };
};

/** Parse and check a body. `tree` is present only when there are no problems. */
export function checkBody(body: string): { problems: Problem[]; tree?: Root; components: string[] } {
  let tree: Root;
  try {
    tree = processor.parse(body) as Root;
  } catch (err) {
    const e = err as { line?: number; reason?: string; message: string };
    return { problems: [{ line: e.line ?? null, message: friendly(e.reason ?? e.message) }], components: [] };
  }

  const problems: Problem[] = [];
  const used = new Set<string>();
  const at = (n: AnyNode) => n.position?.start.line ?? null;

  const walk = (nodes: AnyNode[] | undefined) => {
    for (const n of nodes ?? []) {
      switch (n.type as string) {
        case 'mdxjsEsm':
          problems.push({ line: at(n), message: 'Lines starting with import or export aren\'t allowed — photos and quotes are imported automatically.' });
          break;
        case 'mdxFlowExpression':
        case 'mdxTextExpression':
          problems.push({ line: at(n), message: 'Curly braces { } run code when the site builds, so they aren\'t allowed. To show a brace as text, type \\{ or \\}.' });
          break;
        case 'mdxJsxFlowElement':
        case 'mdxJsxTextElement':
          checkElement(n, problems, used);
          break;
        case 'link':
        case 'image':
        case 'definition':
          if (n.url && !safeUrl(n.url)) problems.push({ line: at(n), message: `That link (${n.url.slice(0, 40)}) isn't a web address.` });
          break;
      }
      walk(n.children);
    }
  };
  walk(tree.children as AnyNode[]);

  const components = Object.keys(COMPONENTS).filter((c) => used.has(c));
  return problems.length ? { problems, components } : { problems, tree, components };
}

function checkElement(n: AnyNode, problems: Problem[], used: Set<string>) {
  const line = n.position?.start.line ?? null;
  const name = n.name ?? '';
  if (!name) return void problems.push({ line, message: 'Empty tags <> </> aren\'t allowed.' });
  if (/^[a-z]/.test(name)) {
    return void problems.push({ line, message: `HTML tags like <${name}> aren't allowed — use Markdown instead. To show a < as text, type \\<.` });
  }
  const spec = COMPONENTS[name];
  if (!spec) {
    return void problems.push({ line, message: `<${name}> isn't something this site knows. Allowed: ${Object.keys(COMPONENTS).map((c) => `<${c}>`).join(', ')}.` });
  }
  used.add(name);

  const seen = new Set<string>();
  for (const a of n.attributes ?? []) {
    if (a.type !== 'mdxJsxAttribute' || !a.name) {
      problems.push({ line, message: `<${name}> can't take {…} — only attributes like name="text".` });
      continue;
    }
    const rule = spec.attrs[a.name];
    if (!rule) { problems.push({ line, message: `<${name}> doesn't have a "${a.name}". It takes: ${Object.keys(spec.attrs).join(', ')}.` }); continue; }
    if (typeof a.value !== 'string') { problems.push({ line, message: `<${name}> ${a.name} needs a value in quotes, like ${a.name}="…".` }); continue; }
    if (rule.oneOf && !rule.oneOf.includes(a.value)) problems.push({ line, message: `<${name}> ${a.name} must be one of: ${rule.oneOf.join(', ')}.` });
    if (rule.photo && !PHOTO.test(a.value)) problems.push({ line, message: `<${name}> src must be a photo path starting /photos/.` });
    if (rule.still && !STILL.test(a.value)) problems.push({ line, message: `<${name}> src must be the video's still, as Add photos or video writes it: /photos/…/01-name.jpg.` });
    seen.add(a.name);
  }
  for (const [attr, rule] of Object.entries(spec.attrs)) {
    if (rule.required && !seen.has(attr)) problems.push({ line, message: `<${name}> needs ${attr}="…".` });
  }
  if (!spec.children && n.children?.length) problems.push({ line, message: `<${name} /> can't have anything inside it — close it with />.` });
}

/** Parser messages, made readable for someone who isn't a programmer. */
function friendly(reason: string): string {
  if (/Unexpected character .* before name|Unexpected lazy line|Unexpected end of file in name/i.test(reason)) {
    return `A < is being read as the start of a tag. To show a < as text, type \\<. (${reason})`;
  }
  if (/expression|acorn|Could not parse/i.test(reason)) {
    return `A { is being read as code. To show a brace as text, type \\{. (${reason})`;
  }
  if (/Expected a closing tag/i.test(reason)) return `A tag is opened but never closed. (${reason})`;
  return reason;
}

// ---- preview -------------------------------------------------------------

const attr = (n: AnyNode, key: string) => {
  const a = n.attributes?.find((x) => x.name === key);
  return typeof a?.value === 'string' ? a.value : undefined;
};

/**
 * A spot the grammar check flagged, as a range of the body's source. The
 * preview underlines it; the page's script makes it something to tap.
 */
export interface Mark { start: number; end: number; id: number; kind: string }
export interface Marked { source: string; marks: Mark[] }

/** Which stretches of a text run's value the marks cover, in order, none overlapping. */
function cuts(runs: Run[], marks: Mark[]): { from: number; to: number; mark: Mark }[] {
  const found: { from: number; to: number; mark: Mark }[] = [];
  for (const mark of marks) {
    for (const r of runs) {
      const a = Math.max(mark.start, r.s);
      const b = Math.min(mark.end, r.s + r.m);
      if (a >= b) continue;
      // Where source and text differ (an &amp;), the whole stretch is marked.
      found.push(r.x ? { from: r.v + (a - r.s), to: r.v + (b - r.s), mark } : { from: r.v, to: r.v + r.n, mark });
    }
  }
  found.sort((x, y) => x.from - y.from);
  const out: typeof found = [];
  for (const c of found) if (!out.length || c.from >= out[out.length - 1].to) out.push(c);
  return out;
}

/** `value` as pieces: plain where nothing is flagged, `wrap`ped where something is. */
function pieces<T>(value: string, runs: Run[], marks: Mark[], plain: (s: string) => T, wrap: (s: string, m: Mark) => T): T[] {
  const out: T[] = [];
  let at = 0;
  for (const c of cuts(runs, marks)) {
    if (c.from > at) out.push(plain(value.slice(at, c.from)));
    out.push(wrap(value.slice(c.from, c.to), c.mark));
    at = c.to;
  }
  if (at < value.length) out.push(plain(value.slice(at)));
  return out;
}

const markProps = (m: Mark) => ({ className: ['gr', `gr--${m.kind}`], dataG: String(m.id), tabIndex: 0, role: 'button' });

/** Split the body's text nodes around the marks (before the quotes are curled, so offsets still mean the source). */
function markTree(node: AnyNode, { source, marks }: Marked) {
  if (!node.children) return;
  node.children = node.children.flatMap((c): AnyNode[] => {
    const a = (c.position as { start: { offset?: number }; end: { offset?: number } } | undefined)?.start.offset;
    const b = (c.position as { start: { offset?: number }; end: { offset?: number } } | undefined)?.end.offset;
    if (c.type !== 'text' || a == null || b == null || !marks.some((m) => m.start < b && m.end > a)) {
      markTree(c, { source, marks });
      return [c];
    }
    const value = (c as { value: string }).value;
    return pieces<AnyNode>(
      value, runsOf(value, source, a, b), marks,
      (s) => ({ type: 'text', value: s }) as AnyNode,
      (s, m) => ({ type: 'grammarMark', mark: m, children: [{ type: 'text', value: s }] }) as unknown as AnyNode,
    );
  });
}

/** The same markup the site's components produce, so the preview looks like the page. */
const component = (marked?: Marked) => (state: State, node: AnyNode): Element => {
  const el = (tag: string, cls: string, children: ElementContent[], props: Record<string, unknown> = {}): Element =>
    ({ type: 'element', tagName: tag, properties: { className: cls ? cls.split(' ') : undefined, ...props } as Element['properties'], children });
  const text = (value: string): ElementContent => ({ type: 'text', value });
  const kids = state.all(node as never) as ElementContent[];

  switch (node.name) {
    case 'Photo':
    case 'Video': {
      const video = node.name === 'Video';
      const caption = attr(node, 'caption');
      const runs = caption && marked ? attributeRuns(node, 'caption', marked.source)?.runs : null;
      const img = el('img', '', [], { src: attr(node, 'src') ?? '', alt: attr(node, 'alt') ?? '', loading: 'lazy' });
      return el('figure', `photo photo--${attr(node, 'size') ?? 'wide'}${video ? ' photo--video' : ''}`, [
        video ? el('span', 'photo__still', [img]) : img, // the preview doesn't play: the still, with a play mark on it
        ...(caption ? [el('figcaption', '', runs && marked
          ? pieces<ElementContent>(caption, runs, marked.marks, text, (s, m) => el('mark', '', [text(s)], markProps(m)))
          : [text(caption)])] : []),
      ]);
    }
    case 'PullQuote': {
      const by = attr(node, 'attribution');
      return el('blockquote', 'pull', [el('p', 'pull__text', kids), ...(by ? [el('cite', 'pull__cite', [text(by)])] : [])]);
    }
    case 'Aside':
      return el('aside', 'note', [el('p', 'note__term', [text(attr(node, 'term') ?? '')]), el('div', 'note__body', kids)]);
    default:
      return el('span', '', []);
  }
};

/**
 * Render a checked body to HTML for the preview pane. Only call with a tree
 * from checkBody. With `marked`, the grammar check's spots are underlined.
 */
export function renderPreview(tree: Root, marked?: Marked): string {
  const clone = structuredClone(tree);
  if (marked?.marks.length) markTree(clone as unknown as AnyNode, marked);
  const t = unified().use(remarkSmartypants).runSync(clone) as Root;
  // `grammarMark` is this file's own node (markTree), so the handler list is wider than mdast's.
  const handlers = {
    mdxJsxFlowElement: component(marked),
    mdxJsxTextElement: component(marked),
    grammarMark: (state: State, node: { mark: Mark }): Element => ({
      type: 'element', tagName: 'mark', properties: markProps(node.mark), children: state.all(node as never) as ElementContent[],
    }),
  };
  return toHtml(toHast(t, { handlers: handlers as never }));
}

// ---- splitting the file ---------------------------------------------------

/**
 * Frontmatter (through its closing `---\n`), the body without its import lines,
 * and which allowed components those import lines brought in.
 */
export function splitEntry(text: string): { head: string; body: string; imported: string[] } {
  const close = text.indexOf('\n---\n', 3);
  if (!text.startsWith('---') || close < 0) throw new Error('no frontmatter');
  const head = text.slice(0, close + 5);
  let rest = text.slice(close + 5).replace(/^\n/, '');
  // The import block, then the one blank line after it.
  const block = rest.match(/^(?:import [^\n]*\n)+\n?/);
  if (block) rest = rest.slice(block[0].length);
  const imported = Object.keys(COMPONENTS).filter((c) => block?.[0].includes(COMPONENTS[c].importLine));
  return { head, body: rest, imported };
}

/**
 * Put a file back together, importing every component the body uses plus any
 * the file already imported (harmless if unused, and an unchanged save then
 * reproduces the file byte for byte).
 */
export function joinEntry(head: string, body: string, components: string[]): string {
  const imports = Object.keys(COMPONENTS).filter((c) => components.includes(c)).map((c) => COMPONENTS[c].importLine);
  const clean = `${body.replace(/\r\n/g, '\n').replace(/\s+$/, '')}\n`;
  return `${head}\n${imports.length ? `${imports.join('\n')}\n\n` : ''}${clean}`;
}
