/**
 * The grammar check, on the page (grammar-core.ts has the whole picture).
 *
 * One button. Pressing it reads the page's boxes, has them checked, and lists
 * what was found: each with the checker's reason, a fix to tap, and "keep as
 * written". Where a box has a preview, the same spots are underlined in it and
 * can be tapped there.
 *
 * Nothing is ever changed without a tap, a fix only changes the box — saving is
 * still the page's own step — and every fix can be undone here.
 *
 * The page owns its boxes and its preview; this module is told about them and
 * calls back when the preview should be drawn again with its underlines.
 */
import {
  chunk, fromLanguageTool, isDictionary, keepable, keyOf, locate, ltForm, LT_URL, shift, stillThere, withoutKept,
  type Issue, type Kind, type Match, type Seg,
} from './grammar-core.ts';

export interface Target {
  /** Sent to the server and used in the map back: letters, digits, : _ - only. */
  id: string;
  /** What the list calls this box: "Title", "Text", "Caption 2". */
  label: string;
  el: HTMLInputElement | HTMLTextAreaElement;
  /** An entry or picture body (Markdown plus the site's components). */
  mdx?: boolean;
}

export interface Options {
  /** The boxes to check, in reading order. Asked each time the button is pressed. */
  targets: () => Target[];
  button: HTMLButtonElement;
  /** A line of text about the last check. */
  status: HTMLElement;
  /** Where the list goes. */
  list: HTMLElement;
  /** Names this piece of writing, so "keep as written" is remembered on this device. */
  storageKey: string;
  /** The box that has a preview: `content` holds its HTML, `scroller` scrolls it. */
  preview?: { field: string; content: HTMLElement; scroller: HTMLElement; refresh: () => void };
}

export interface Grammar {
  /** The spots to underline for a box, as the preview endpoint takes them. */
  marks(field: string): [number, number, number, Kind][];
  /** Call when the preview's HTML has been replaced. */
  rendered(): void;
  /** For a nudge before publishing. */
  state(): { checked: 'never' | 'stale' | 'fresh'; open: number };
  run(): Promise<void>;
}

type Item = Issue & {
  state: 'open' | 'fixed' | 'kept';
  order: number;
  label: string;
  /** While fixed: what was there, and what replaced it. */
  was?: string;
  used?: string;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const post = (body: unknown) =>
  fetch('/api/admin/grammar', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-cleatus-admin': '1' },
    body: JSON.stringify(body),
  });

const KIND_LABEL: Record<Kind, string> = { spelling: 'Spelling', grammar: 'Grammar', punctuation: 'Punctuation', name: 'Name or foreign word' };
const ENGINE: Record<string, string> = { claude: 'Claude', languagetool: 'LanguageTool' };
const MAX_REMEMBERED_SPOTS = 300;

export function grammar(opts: Options): Grammar {
  let items: Item[] = [];
  let checked: 'never' | 'stale' | 'fresh' = 'never';
  let engine = 'languagetool';
  let note = '';
  let busy = false;
  let kept = new Set<string>();
  const targets = new Map<string, Target>();
  const snap = new Map<string, string>();
  const listening = new WeakSet<Element>();

  const storeKey = `cw-grammar:${opts.storageKey}`;
  let dismissed: string[] = [];
  try { dismissed = JSON.parse(localStorage.getItem(storeKey) ?? '[]'); } catch { /* private mode: remembered for this visit only */ }
  if (!Array.isArray(dismissed)) dismissed = [];
  const saveDismissed = () => {
    dismissed = dismissed.slice(-MAX_REMEMBERED_SPOTS);
    try { localStorage.setItem(storeKey, JSON.stringify(dismissed)); } catch { /* as above */ }
  };

  const open = () => items.filter((i) => i.state === 'open');
  const byId = (id: number) => items.find((i) => i.id === id);
  const boxOf = (item: Item) => {
    const t = targets.get(item.field);
    return t?.el.isConnected ? t.el : null;
  };
  const sort = () => items.sort((a, b) => a.order - b.order || a.start - b.start);

  // ---- keeping up with typing -------------------------------------------------

  function watch(t: Target) {
    if (listening.has(t.el)) return;
    listening.add(t.el);
    t.el.addEventListener('input', () => {
      const id = [...targets].find(([, x]) => x.el === t.el)?.[0];
      if (id == null) return;
      const before = snap.get(id);
      const now = t.el.value;
      if (before == null || before === now) return;
      const had = items.length;
      items = shift(items, id, before, now);
      snap.set(id, now);
      const wasFresh = checked === 'fresh';
      if (wasFresh) checked = 'stale';
      if (wasFresh || items.length !== had) draw();
    });
  }

  /** Change a box's text ourselves, carry every other spot across, and let the page know. */
  function replace(item: Item, el: HTMLInputElement | HTMLTextAreaElement, text: string) {
    const before = el.value;
    el.setRangeText(text, item.start, item.end, 'preserve');
    const now = el.value;
    const others = shift(items.filter((i) => i !== item), item.field, before, now);
    item.end = item.start + text.length;
    items = [...others, item];
    sort();
    snap.set(item.field, now);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ---- the check ----------------------------------------------------------------

  async function languageTool(text: string): Promise<Match[]> {
    const out: Match[] = [];
    for (const piece of chunk(text)) {
      let res: Response;
      try {
        res = await fetch(LT_URL, {
          method: 'POST',
          body: new URLSearchParams(ltForm(piece.text)),
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(30_000),
        });
      } catch {
        throw new Error('LanguageTool couldn’t be reached. Check the connection and try again.');
      }
      if (res.status === 429) throw new Error('LanguageTool is busy just now. Try again in a minute.');
      if (!res.ok) throw new Error(`LanguageTool couldn’t check this (it answered ${res.status}). Try again in a minute.`);
      try {
        out.push(...fromLanguageTool(await res.json(), piece.text, piece.offset));
      } catch {
        throw new Error('LanguageTool sent an answer that couldn’t be read. Try again in a minute.');
      }
    }
    return out;
  }

  async function run() {
    if (busy) return;
    busy = true;
    closePop();
    opts.button.disabled = true;
    opts.button.textContent = 'Checking…';
    opts.status.textContent = 'Checking…';
    opts.status.classList.remove('is-bad');
    try {
      const now = opts.targets().filter((t) => t.el.isConnected);
      const sent: Record<string, string> = {};
      for (const t of now) sent[t.id] = t.el.value;
      if (!now.some((t) => t.el.value.trim())) {
        finish([], now, sent);
        opts.status.textContent = 'There’s nothing written to check yet.';
        checked = 'never';
        return;
      }

      const res = await post({ fields: now.map((t) => ({ id: t.id, text: sent[t.id], mdx: !!t.mdx })) });
      if (!res.ok) throw new Error('The check couldn’t run just now. Try again in a moment.');
      const out = (await res.json()) as { engine: string; text: string; segs: Seg[]; kept: string[]; unread: string[]; matches?: Match[]; note?: string };

      kept = new Set(out.kept ?? []);
      engine = out.matches ? 'claude' : 'languagetool';
      note = [
        out.note ?? '',
        (out.unread ?? []).length
          ? 'The text has a problem that has to be put right before it can be read (see the list under it); everything else was checked.'
          : '',
      ].filter(Boolean).join(' ');
      const matches = out.matches ?? await languageTool(out.text);

      const found = withoutKept(locate(matches, out.text, out.segs, sent), kept).filter((i) => !dismissed.includes(keyOf(i)));
      finish(found, now, sent);
    } catch (e) {
      opts.status.textContent = (e as Error).message || 'The check couldn’t run just now.';
      opts.status.classList.add('is-bad');
    } finally {
      busy = false;
      opts.button.disabled = false;
      opts.button.textContent = checked === 'never' ? 'Check grammar' : 'Check again';
    }
  }

  /** Take a finished check's results, allowing for anything typed while it ran. */
  function finish(found: Issue[], now: Target[], sent: Record<string, string>) {
    targets.clear();
    snap.clear();
    let placed: Item[] = found.map((i) => ({
      ...i, state: 'open', order: now.findIndex((t) => t.id === i.field), label: now.find((t) => t.id === i.field)?.label ?? '',
    }));
    let typed = false;
    for (const t of now) {
      targets.set(t.id, t);
      watch(t);
      const value = t.el.value;
      if (value !== sent[t.id]) { placed = shift(placed, t.id, sent[t.id], value); typed = true; }
      snap.set(t.id, value);
    }
    items = placed;
    sort();
    checked = typed ? 'stale' : 'fresh';
    draw();
    opts.preview?.refresh();
  }

  // ---- what to do about one ---------------------------------------------------

  function fix(item: Item, replacement: string) {
    const el = boxOf(item);
    if (!el || !item.fixable || !stillThere(item, el.value)) return gone(item);
    item.was = el.value.slice(item.start, item.end);
    item.used = replacement;
    item.state = 'fixed';
    replace(item, el, replacement);
  }

  function undo(item: Item) {
    if (item.state === 'kept') {
      const word = isDictionary(item.rule) ? keepable(item.text) : null;
      if (word) {
        forget([word]);
      } else {
        dismissed = dismissed.filter((k) => k !== keyOf(item));
        saveDismissed();
        item.state = 'open';
      }
      return;
    }
    const el = boxOf(item);
    if (!el || item.was == null || el.value.slice(item.start, item.end) !== item.used) return gone(item);
    const was = item.was;
    item.state = 'open';
    item.was = item.used = undefined;
    replace(item, el, was);
  }

  /** The text under a spot has changed since the check: it can't be acted on any more. */
  function gone(item: Item) {
    items = items.filter((i) => i !== item);
    if (checked === 'fresh') checked = 'stale';
  }

  function keep(item: Item) {
    const word = isDictionary(item.rule) ? keepable(item.text) : null;
    if (word) return remember([word]);
    dismissed.push(keyOf(item));
    saveDismissed();
    item.state = 'kept';
  }

  /** Words the owners say are right: shared, so nobody is asked twice. */
  async function remember(words: string[]) {
    for (const i of items) if (i.state === 'open' && isDictionary(i.rule) && words.includes(keepable(i.text) ?? '')) i.state = 'kept';
    for (const w of words) kept.add(w);
    draw();
    opts.preview?.refresh();
    try {
      const res = await post({ keep: words });
      if (!res.ok) throw new Error();
      kept = new Set(((await res.json()) as { kept: string[] }).kept);
    } catch {
      for (const w of words) kept.delete(w);
      for (const i of items) if (i.state === 'kept' && isDictionary(i.rule) && words.includes(keepable(i.text) ?? '')) i.state = 'open';
      say('That couldn’t be remembered just now. Try again in a moment.', true);
    }
  }

  async function forget(words: string[]) {
    for (const w of words) kept.delete(w);
    for (const i of items) if (i.state === 'kept' && isDictionary(i.rule) && words.includes(keepable(i.text) ?? '')) i.state = 'open';
    draw();
    opts.preview?.refresh();
    try {
      const res = await post({ unkeep: words });
      if (!res.ok) throw new Error();
      kept = new Set(((await res.json()) as { kept: string[] }).kept);
    } catch {
      say('That couldn’t be changed just now. Try again in a moment.', true);
    }
  }

  /** Put the cursor on it in its box, scrolled into view. */
  function goTo(item: Item) {
    const el = boxOf(item);
    if (!el) return gone(item);
    if (el instanceof HTMLTextAreaElement) {
      // How far down the box this text is: measure the box with only what comes before it.
      const whole = el.value;
      const keepScroll = el.scrollTop;
      el.value = whole.slice(0, item.start);
      const y = el.scrollHeight;
      el.value = whole;
      el.scrollTop = y > el.clientHeight ? Math.max(0, y - el.clientHeight / 2) : keepScroll;
    }
    el.focus({ preventScroll: true });
    el.setSelectionRange(item.start, item.end);
    el.scrollIntoView({ block: 'nearest' });
  }

  /** Show where it is without bringing up the keyboard: in the preview if it's there. */
  function show(item: Item) {
    const mark = opts.preview?.content.querySelector<HTMLElement>(`mark.gr[data-g="${item.id}"]`);
    if (!mark) return goTo(item);
    mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
    for (const m of opts.preview!.content.querySelectorAll(`mark.gr[data-g="${item.id}"]`)) {
      m.classList.remove('is-flash');
      void (m as HTMLElement).offsetWidth;
      m.classList.add('is-flash');
    }
  }

  // ---- drawing ------------------------------------------------------------------

  function say(text: string, bad = false) {
    opts.status.textContent = text;
    opts.status.classList.toggle('is-bad', bad);
  }

  function acts(item: Item): string {
    if (item.state === 'fixed') {
      return `<p class="gr-done">Changed <del>${esc(item.was ?? '')}</del> to <ins>${item.used ? esc(item.used) : '(nothing)'}</ins> <button type="button" class="gr-quiet" data-undo>Undo</button></p>`;
    }
    if (item.state === 'kept') {
      const word = isDictionary(item.rule);
      return `<p class="gr-done">${word ? `<b>${esc(item.text)}</b> is remembered as right` : 'Kept as written'} <button type="button" class="gr-quiet" data-undo>Undo</button></p>`;
    }
    const fixes = item.fixable
      ? item.replacements.map((r, n) => `<button type="button" class="gr-fix" data-fix="${n}">${r ? esc(r) : 'Take it out'}</button>`).join('')
      : item.replacements.length
        ? `<span class="gr-byhand">Suggested: <b>${item.replacements.map(esc).join('</b> or <b>')}</b> — change this one by hand.</span>`
        : '';
    return `<p class="gr-msg">${esc(item.message)}</p>
      <div class="gr-acts">${fixes}
        <button type="button" class="gr-quiet" data-keep>${isDictionary(item.rule) ? 'It’s right — remember it' : 'Keep as written'}</button>
        <button type="button" class="gr-quiet" data-goto>Go to it in the text</button>
      </div>`;
  }

  const card = (item: Item) => `
    <button type="button" class="gr-where" data-show title="Show where this is">
      <span class="mono gr-label">${esc(item.label)} · ${KIND_LABEL[item.kind]}</span>
      <span class="gr-ctx">${esc(item.before.length >= 40 ? `…${item.before.slice(-40)}` : item.before)}<b>${esc(item.text)}</b>${esc(item.after.length >= 40 ? `${item.after.slice(0, 40)}…` : item.after)}</span>
    </button>
    ${acts(item)}`;

  const li = (item: Item) => `<li class="gr-item gr-item--${item.kind} is-${item.state}" data-g="${item.id}">${card(item)}</li>`;

  function draw() {
    const main = items.filter((i) => i.kind !== 'name');
    const names = items.filter((i) => i.kind === 'name');
    const todo = main.filter((i) => i.state === 'open').length;
    const namesOpen = names.filter((i) => i.state === 'open').length;

    if (checked !== 'never') {
      const counts = [
        todo ? `${todo} to look at` : '',
        namesOpen ? `${namesOpen} ${namesOpen === 1 ? 'name or foreign word' : 'names or foreign words'}` : '',
      ].filter(Boolean).join(' · ');
      say([
        checked === 'stale' ? 'The text has changed since this check — check again when you’re ready.' : '',
        counts ? `${counts}.` : items.length ? 'Nothing left to look at.' : 'Nothing to fix.',
        `Checked by ${ENGINE[engine] ?? engine}.`,
        note,
      ].filter(Boolean).join(' '));
    }

    const words = [...kept].sort();
    opts.list.innerHTML = [
      main.length ? `<ol class="gr-items">${main.map(li).join('')}</ol>` : '',
      names.length
        ? `<details class="gr-names"${todo ? '' : ' open'}>
            <summary>Names and foreign words (${namesOpen})</summary>
            <p class="gr-hint">The checker doesn’t know these words. If one is right, say so and neither of you will be asked about it again.</p>
            ${namesOpen > 1 ? '<button type="button" class="btn gr-all" data-keep-all>They’re all right — remember them</button>' : ''}
            <ol class="gr-items">${names.map(li).join('')}</ol>
          </details>`
        : '',
      words.length && checked !== 'never'
        ? `<details class="gr-kept">
            <summary>Words remembered as right (${words.length})</summary>
            <p class="gr-hint">Shared between you. Take one out and the checker will ask about it again.</p>
            <ul>${words.map((w) => `<li>${esc(w)} <button type="button" data-forget="${esc(w)}" aria-label="Forget ${esc(w)}">×</button></li>`).join('')}</ul>
          </details>`
        : '',
    ].join('');
    opts.list.hidden = !opts.list.innerHTML;
    syncPop();
  }

  // ---- the little card under an underlined word in the preview ---------------

  let pop: HTMLElement | null = null;
  let popFor: number | null = null;

  function closePop() {
    pop?.remove();
    pop = null;
    popFor = null;
  }

  function openPop(item: Item, mark: HTMLElement) {
    closePop();
    const scroller = opts.preview!.scroller;
    pop = document.createElement('div');
    pop.className = `gr-pop gr-item gr-item--${item.kind} is-${item.state}`;
    pop.dataset.g = String(item.id);
    pop.setAttribute('role', 'group');
    pop.setAttribute('aria-label', 'Suggestion');
    pop.innerHTML = `${card(item)}<button type="button" class="gr-pop__close" data-close aria-label="Close">×</button>`;
    scroller.append(pop);
    popFor = item.id;
    const m = mark.getBoundingClientRect();
    const s = scroller.getBoundingClientRect();
    const width = Math.min(22 * 16, scroller.clientWidth - 16);
    pop.style.width = `${width}px`;
    pop.style.top = `${m.bottom - s.top + scroller.scrollTop + 6}px`;
    pop.style.left = `${Math.max(8, Math.min(m.left - s.left + scroller.scrollLeft, scroller.clientWidth - width - 8))}px`;
    pop.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /** After a redraw: keep the card on the same spot if it's still there. */
  function syncPop() {
    if (popFor == null) return;
    const item = byId(popFor);
    const mark = opts.preview?.content.querySelector<HTMLElement>(`mark.gr[data-g="${popFor}"]`);
    if (item && mark && item.state === 'open') openPop(item, mark);
    else closePop();
  }

  function labelMarks() {
    for (const m of opts.preview?.content.querySelectorAll<HTMLElement>('mark.gr') ?? []) {
      const item = byId(Number(m.dataset.g));
      if (item) m.setAttribute('aria-label', `${KIND_LABEL[item.kind]}: ${item.text}. Press for a suggestion.`);
    }
  }

  // ---- taps -----------------------------------------------------------------------

  function onClick(ev: Event) {
    const el = ev.target as HTMLElement;
    const btn = el.closest<HTMLElement>('button');
    if (!btn) return;
    if (btn.dataset.close != null) return closePop();
    if (btn.dataset.forget != null) return void forget([btn.dataset.forget]);
    if (btn.dataset.keepAll != null) {
      const words = [...new Set(items.filter((i) => i.kind === 'name' && i.state === 'open').map((i) => keepable(i.text)).filter((w): w is string => !!w))];
      return void (words.length && remember(words));
    }
    const item = byId(Number(btn.closest<HTMLElement>('[data-g]')?.dataset.g));
    if (!item) return;
    if (btn.dataset.show != null) return show(item);
    if (btn.dataset.goto != null) { closePop(); return goTo(item); }
    if (btn.dataset.fix != null) fix(item, item.replacements[Number(btn.dataset.fix)] ?? '');
    else if (btn.dataset.undo != null) undo(item);
    else if (btn.dataset.keep != null) keep(item);
    else return;
    draw();
    opts.preview?.refresh();
  }

  opts.list.addEventListener('click', onClick);
  opts.button.addEventListener('click', run);
  if (opts.preview) {
    const { scroller, content } = opts.preview;
    scroller.classList.add('gr-scroller');
    const onMark = (ev: Event) => {
      const mark = (ev.target as HTMLElement).closest<HTMLElement>('mark.gr');
      if (mark && content.contains(mark)) {
        const item = byId(Number(mark.dataset.g));
        if (item) { ev.preventDefault(); popFor === item.id ? closePop() : openPop(item, mark); }
        return;
      }
      if (pop?.contains(ev.target as Node)) return onClick(ev);
      closePop();
    };
    scroller.addEventListener('click', onMark);
    scroller.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') return closePop();
      if ((ev.key === 'Enter' || ev.key === ' ') && (ev.target as HTMLElement).matches('mark.gr')) onMark(ev);
    });
  }

  return {
    marks: (field) => items.filter((i) => i.field === field && i.state === 'open' && i.end > i.start).map((i) => [i.start, i.end, i.id, i.kind]),
    rendered() { labelMarks(); syncPop(); },
    state: () => ({ checked, open: open().length }),
    run,
  };
}
