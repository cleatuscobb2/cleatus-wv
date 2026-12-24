/**
 * The grammar check's page script, driven with stand-in boxes and a stand-in
 * network (nothing leaves this process).
 *
 * What these pin down: a tapped fix or undo changes the flagged characters and
 * no others — including after the page has written to a box itself without an
 * `input` event, as the entry editor does when a photo is dropped into the text
 * or the photo paths follow a new title.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LT_URL } from './grammar-core.ts';
import { extract } from './grammar-extract.ts';
import { checkBody } from './mdx.ts';

type Listener = (ev: { type: string; target: unknown; preventDefault(): void }) => void;

class FakeEl {
  value = '';
  isConnected = true;
  textContent = '';
  innerHTML = '';
  hidden = false;
  disabled = false;
  dataset: Record<string, string> = {};
  listeners = new Map<string, Listener[]>();
  classList = { add() {}, remove() {}, toggle() {} };
  addEventListener(type: string, f: Listener) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), f]); }
  dispatchEvent(ev: Event) {
    Object.defineProperty(ev, 'target', { value: this, configurable: true });
    for (const f of this.listeners.get(ev.type) ?? []) f(ev as never);
    return true;
  }
  fire(type: string, target: unknown) { for (const f of this.listeners.get(type) ?? []) f({ type, target, preventDefault() {} }); }
  setRangeText(text: string, start: number, end: number) { this.value = this.value.slice(0, start) + text + this.value.slice(end); }
}

const lt = (offset: number, length: number, value: string, id: string, category: string) =>
  ({ offset, length, message: 'm', replacements: [{ value }], rule: { id, issueType: 'misspelling', category: { id: category } } });

/** A stand-in LanguageTool: a/an, a lower-case i, and a doubled comma to take out. */
const AN = /\ba(?= [aeiou])/g;
const I = /\bi\b/g;
function fakeLanguageTool(text: string) {
  return {
    matches: [
      ...[...text.matchAll(AN)].map((m) => lt(m.index, 1, 'an', 'EN_A_VS_AN', 'GRAMMAR')),
      ...[...text.matchAll(I)].map((m) => lt(m.index, 1, 'I', 'I_LOWERCASE', 'CASING')),
      ...[...text.matchAll(/,(?=,)/g)].map((m) => lt(m.index, 1, '', 'DOUBLE_PUNCTUATION', 'PUNCTUATION')),
    ],
  };
}
const corrected = (s: string) => s.replace(AN, 'an').replace(I, 'I');

const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
globalThis.fetch = (async (url: string, init: { body: string | URLSearchParams }) => {
  if (url === '/api/admin/grammar') {
    const input = JSON.parse(init.body as string);
    if (!input.fields) return reply({ kept: [] });
    const trees: Record<string, never> = {};
    for (const f of input.fields) if (f.mdx) trees[f.id] = checkBody(f.text).tree as never;
    const { text, segs } = extract(input.fields, trees);
    return reply({ engine: 'languagetool', text, segs, unread: [], kept: [] });
  }
  if (url === LT_URL) return reply(fakeLanguageTool(new URLSearchParams(init.body as URLSearchParams).get('text')!));
  throw new Error(`unexpected request to ${url}`);
}) as never;

const { grammar } = await import('./grammar-ui.ts');

function setup(body: string, title = '') {
  const bodyEl = new FakeEl();
  const titleEl = new FakeEl();
  bodyEl.value = body;
  titleEl.value = title;
  const list = new FakeEl();
  const gr = grammar({
    targets: () => [{ id: 'title', label: 'Title', el: titleEl as never }, { id: 'body', label: 'Text', el: bodyEl as never, mdx: true }],
    button: new FakeEl() as never, status: new FakeEl() as never, list: list as never, storageKey: `test-${Math.random()}`,
  });
  const tap = (id: number, what: 'fix' | 'undo') => {
    const btn = {
      dataset: what === 'fix' ? { fix: '0' } : { undo: '' },
      closest: (sel: string): unknown => (sel === 'button' ? btn : { dataset: { g: String(id) } }),
    };
    list.fire('click', btn);
  };
  return { bodyEl, titleEl, gr, tap };
}

/** The entry editor's insertAtCursor, word for word, with `at` standing in for the caret. It fires no event. */
function insertAtCursor(el: FakeEl, at: number, text: string) {
  const v = el.value;
  const before = v.slice(0, at).replace(/\s*$/, '');
  const after = v.slice(at).replace(/^\s*/, '');
  el.value = `${before}${before ? '\n\n' : ''}${text}${after ? `\n\n${after}` : '\n'}`;
}

const PHOTO = '<Photo src="/photos/japan-2022/day-one/07-temple.jpg" caption="" />';
const DAY = 'First paragraph of the day, written late.\n\nWe sat on the sand and i ate a apple and a orange while Beth read a old map and laughed at a awful pun.\n';

test('a fix lands on its word after typing above it, and undo puts the word back', async () => {
  const t = setup('We sat and i ate a apple.\n');
  await t.gr.run();
  assert.deepEqual(t.gr.state(), { checked: 'fresh', open: 2 });
  t.bodyEl.value = `Hi. ${t.bodyEl.value}`;
  t.bodyEl.dispatchEvent(new Event('input'));
  const an = t.gr.marks('body').find((m) => t.bodyEl.value.slice(m[0], m[1]) === 'a')!;
  t.tap(an[2], 'fix');
  assert.equal(t.bodyEl.value, 'Hi. We sat and i ate an apple.\n');
  t.tap(an[2], 'undo');
  assert.equal(t.bodyEl.value, 'Hi. We sat and i ate a apple.\n');
});

test('a photo dropped into the text without a word to anyone: every fix still lands on its own word', async () => {
  // Each caret position in the first paragraph moves the text below by a different amount.
  for (let caret = 0; caret <= 41; caret++) {
    const t = setup(DAY);
    await t.gr.run();
    const ids = t.gr.marks('body').map((m) => m[2]);
    assert.equal(ids.length, 5);
    insertAtCursor(t.bodyEl, caret, PHOTO);
    const withPhoto = t.bodyEl.value;
    for (const id of ids) t.tap(id, 'fix');
    assert.equal(t.bodyEl.value, corrected(withPhoto), `caret at ${caret}`);
    assert.ok(checkBody(t.bodyEl.value).tree, 'the text still parses');
  }
});

test('after the page changes a box, the preview is asked to underline the same words and the check is no longer fresh', async () => {
  const t = setup('Intro line here.\n\nWe sat and i ate a apple.\n');
  await t.gr.run();
  const before = t.gr.marks('body').map((m) => [m[2], t.bodyEl.value.slice(m[0], m[1])]);
  insertAtCursor(t.bodyEl, 16, PHOTO);
  const after = t.gr.marks('body').map((m) => [m[2], t.bodyEl.value.slice(m[0], m[1])]);
  assert.deepEqual(after, before);
  assert.equal(t.gr.state().checked, 'stale');
});

test('a photo dropped right against a flagged word moves the word, and its fix goes with it', async () => {
  const t = setup('We sat and i ate a apple.\n');
  await t.gr.run();
  const [first, second] = t.gr.marks('body');
  insertAtCursor(t.bodyEl, first[0], PHOTO); // the caret is just before the lower-case i
  const withPhoto = t.bodyEl.value;
  t.tap(first[2], 'fix');
  assert.equal(t.bodyEl.value, withPhoto.replace(I, 'I'));
  t.tap(second[2], 'fix');
  assert.equal(t.bodyEl.value, corrected(withPhoto));
});

test('a spot the page has written over is dropped, not guessed at', async () => {
  const t = setup('We sat and i ate a apple.\n');
  await t.gr.run();
  const [first, second] = t.gr.marks('body');
  t.bodyEl.value = t.bodyEl.value.replace('and i ate', 'and it ate'); // no event
  const edited = t.bodyEl.value;
  t.tap(first[2], 'fix');
  assert.equal(t.bodyEl.value, edited);
  t.tap(second[2], 'fix');
  assert.equal(t.bodyEl.value, edited.replace(AN, 'an'));
});

test('undoing a "take it out" after a photo is dropped in above puts the character back where it was', async () => {
  const body = 'Intro line here.\n\nWe swam,, then we ate.\n';
  const t = setup(body);
  await t.gr.run();
  const [comma] = t.gr.marks('body');
  t.tap(comma[2], 'fix');
  assert.equal(t.bodyEl.value, 'Intro line here.\n\nWe swam, then we ate.\n');
  insertAtCursor(t.bodyEl, 16, PHOTO);
  t.tap(comma[2], 'undo');
  assert.equal(t.bodyEl.value, `Intro line here.\n\n${PHOTO}\n\nWe swam,, then we ate.\n`);
  assert.ok(checkBody(t.bodyEl.value).tree, 'the text still parses');
});

test('undoing a "take it out" is refused once the text right beside it has changed', async () => {
  const t = setup('We swam,, then we ate.\n');
  await t.gr.run();
  const [comma] = t.gr.marks('body');
  t.tap(comma[2], 'fix');
  t.bodyEl.value = t.bodyEl.value.replace(', then', ', and then');
  const edited = t.bodyEl.value;
  t.tap(comma[2], 'undo');
  assert.equal(t.bodyEl.value, edited);
});

test('a fix to the title that makes the page rewrite the photo paths leaves the fixes below on their words', async () => {
  const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const title = 'We ate a apple';
  const body = `<Photo src="/photos/trip/${slug(title)}/01.jpg" caption="By the water" />\n\nThen i ate a orange.\n`;
  const t = setup(body, title);
  // The entry editor's followPrefix: photo paths follow the title, and the body gets no event.
  let prefix = slug(title);
  t.titleEl.addEventListener('input', () => {
    const next = slug(t.titleEl.value);
    t.bodyEl.value = t.bodyEl.value.split(`/photos/trip/${prefix}/`).join(`/photos/trip/${next}/`);
    prefix = next;
  });
  await t.gr.run();
  const [inTitle] = t.gr.marks('title');
  const inBody = t.gr.marks('body').map((m) => m[2]);
  t.tap(inTitle[2], 'fix');
  assert.equal(t.titleEl.value, 'We ate an apple');
  for (const id of inBody) t.tap(id, 'fix');
  assert.equal(t.bodyEl.value, '<Photo src="/photos/trip/we-ate-an-apple/01.jpg" caption="By the water" />\n\nThen I ate an orange.\n');
});
