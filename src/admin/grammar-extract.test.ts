import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { align, extract } from './grammar-extract.ts';
import { locate, type Match, type Seg } from './grammar-core.ts';
import { checkBody, renderPreview, splitEntry } from './mdx.ts';

const flat = (s: string) => s.replace(/\n/g, ' ');
const read = (body: string, extra: { id: string; text: string }[] = []) => {
  const checked = checkBody(body);
  assert.deepEqual(checked.problems, []);
  return extract([...extra, { id: 'body', text: body, mdx: true }], { body: checked.tree });
};
/** Every stretch marked "the same" really is, wherever it came from. */
const assertExact = (text: string, segs: Seg[], sources: Record<string, string>) => {
  for (const g of segs) {
    if (g.x) assert.equal(flat(sources[g.f].slice(g.s, g.s + g.m)), text.slice(g.p, g.p + g.n));
  }
};
const flag = (text: string, word: string, replacement: string, nth = 0): Match => {
  let at = -1;
  for (let k = 0; k <= nth; k++) at = text.indexOf(word, at + 1);
  assert.ok(at >= 0, `"${word}" is in the reading text`);
  return { offset: at, length: word.length, message: 'm', replacements: [replacement], kind: 'grammar', rule: 'R' };
};

const BODY = [
  '## A "quoted" heading',
  '',
  'We *really* need have it -- they said... \\{ok\\} &amp; fine.',
  'Second line of it\\',
  'hard break here. See [the mapp](https://example.com/mapp) and `some codde`.',
  '',
  '<Photo src="/photos/a/b/01-x.jpg" caption="Their going to the lake" alt="A lake" />',
  '',
  '<Aside term="Porter">',
  'The porters carries the bags.',
  '</Aside>',
  '',
  '- one item',
  '- two **bold** itm',
  '',
  '> quoted line',
  '> the the end',
  '',
  '```',
  'codde in a block',
  '```',
  '',
].join('\n');

test('the reading text has the words and none of the markup', () => {
  const { text, segs, passages } = read(BODY);
  assert.deepEqual(text.split('\n\n'), [
    'A "quoted" heading',
    'We really need have it -- they said... {ok} & fine. Second line of it hard break here. See the mapp and some codde.',
    'Their going to the lake',
    'The porters carries the bags.',
    'one item',
    'two bold itm',
    'quoted line the the end',
  ]);
  assert.deepEqual(passages.map((p) => text.slice(p.offset, p.offset + p.text.length)), text.split('\n\n'));
  assertExact(text, segs, { body: BODY });
  for (const absent of ['example.com', '/photos/', 'A lake', 'Porter', 'in a block', '**', 'Photo']) assert.ok(!text.includes(absent), absent);
});

test('a video’s caption is read as a photograph’s is', () => {
  const body = '<Video src="/photos/a/b/01-x.jpg" caption="Their going to the lake" />\n';
  const out = read(body);
  assert.equal(out.text.trim(), 'Their going to the lake');
  assertExact(out.text, out.segs, { body });
});

test('a fix lands on the right characters of the source, and the page still builds', () => {
  const { text, segs } = read(BODY);
  const fixes: [string, string, number?][] = [
    ['need have', 'need to have'], ['mapp', 'map'], ['Their', "They're"], ['carries', 'carry'], ['itm', 'item'], ['the the', 'the'],
  ];
  const issues = locate(fixes.map(([w, r, n]) => flag(text, w, r, n)), text, segs, { body: BODY });
  assert.equal(issues.length, fixes.length);
  assert.ok(issues.every((i) => i.fixable), 'each sits in one run of plain text');

  let fixed = BODY;
  for (const i of [...issues].reverse()) fixed = fixed.slice(0, i.start) + i.replacements[0] + fixed.slice(i.end);
  assert.ok(fixed.includes('We *really* need to have it -- they said... \\{ok\\} &amp; fine.'));
  assert.ok(fixed.includes('[the map](https://example.com/mapp)'), 'the link text, not its address');
  assert.ok(fixed.includes('caption="They\'re going to the lake" alt="A lake"'));
  assert.ok(fixed.includes('The porters carry the bags.'));
  assert.ok(fixed.includes('- two **bold** item'));
  assert.ok(fixed.includes('> quoted line\n> the end'));
  assert.deepEqual(checkBody(fixed).problems, []);
});

test('what cannot be swapped safely is found but not offered as a one-tap fix', () => {
  const { text, segs } = read(BODY);
  const [across, escaped, entity] = locate(
    [flag(text, 'We really', 'x'), flag(text, '{ok}', 'x'), flag(text, '& fine', 'x')], text, segs, { body: BODY },
  );
  assert.equal(across.fixable, false, 'runs across *emphasis*');
  assert.equal(BODY.slice(across.start, across.end), 'We *really');
  assert.equal(escaped.fixable, false, 'has \\{ in it');
  assert.equal(entity.fixable, false, 'has &amp; in it');
  assert.ok(BODY.slice(entity.start, entity.end).startsWith('&amp;'));
  // Code isn't checked at all.
  assert.deepEqual(locate([flag(text, 'codde', 'code')], text, segs, { body: BODY }), []);
  // A caption's fix can't close its own quotes.
  const [caption] = locate([{ ...flag(text, 'Their', 'x'), replacements: ['say "hi"', "They're"] }], text, segs, { body: BODY });
  assert.deepEqual(caption.replacements, ["They're"]);
});

test('plain boxes are read line by line, each its own passage', () => {
  const title = 'Vaca vibes';
  const summary = 'First line.\n\n  Second line  \nThird';
  const out = extract([{ id: 'title', text: title }, { id: 'summary', text: summary }, { id: 'empty', text: ' \n ' }], {});
  assert.deepEqual(out.text.split('\n\n'), ['Vaca vibes', 'First line.', '  Second line  ', 'Third']);
  assertExact(out.text, out.segs, { title, summary });
  const [i] = locate([flag(out.text, 'Second', '2nd')], out.text, out.segs, { title, summary });
  assert.deepEqual([i.field, summary.slice(i.start, i.end), i.fixable], ['summary', 'Second', true]);
});

test('a body that does not parse is left out; the other boxes are still read', () => {
  const broken = 'Text with a { brace';
  assert.ok(checkBody(broken).problems.length);
  const out = extract([{ id: 'title', text: 'A title' }, { id: 'body', text: broken, mdx: true }], { body: checkBody(broken).tree });
  assert.equal(out.text, 'A title');
});

test('align lines text up with its source, or says it cannot', () => {
  const runs = (value: string, source: string) => align(value, source, 0, source.length);
  assert.deepEqual(runs('plain', 'plain'), [{ v: 0, n: 5, s: 0, m: 5, x: true }]);
  assert.deepEqual(runs('a {b}', 'a \\{b\\}'), [
    { v: 0, n: 2, s: 0, m: 2, x: true }, { v: 2, n: 2, s: 3, m: 2, x: true }, { v: 4, n: 1, s: 6, m: 1, x: true },
  ]);
  assert.deepEqual(runs('a & b', 'a &amp; b'), [
    { v: 0, n: 2, s: 0, m: 2, x: true }, { v: 2, n: 1, s: 2, m: 5, x: false }, { v: 3, n: 2, s: 7, m: 2, x: true },
  ]);
  assert.deepEqual(runs('caf\u00e9', 'caf&#233;'), [{ v: 0, n: 3, s: 0, m: 3, x: true }, { v: 3, n: 1, s: 3, m: 6, x: false }]);
  assert.deepEqual(runs('Q&A; ok', 'Q&A; ok'), [{ v: 0, n: 7, s: 0, m: 7, x: true }], 'not every &…; is an entity');
  assert.deepEqual(runs('one\ntwo', 'one\n> two'), [{ v: 0, n: 4, s: 0, m: 4, x: true }, { v: 4, n: 3, s: 6, m: 3, x: true }]);
  assert.deepEqual(runs('one\ntwo', 'one  \n   two'), [
    { v: 0, n: 3, s: 0, m: 3, x: true }, { v: 3, n: 1, s: 5, m: 1, x: true }, { v: 4, n: 3, s: 9, m: 3, x: true },
  ]);
  assert.equal(runs('caf\u00e9', 'caf&eacute;'), null, 'an entity this file does not know');
  assert.equal(runs('abc', 'abd'), null);
  assert.equal(runs('abc', 'ab'), null);
  assert.equal(runs('ab', 'abc'), null, 'source left over');
});

test('the preview underlines exactly what was flagged', () => {
  const { text, segs } = read(BODY);
  const issues = locate(
    [flag(text, 'need have', 'x'), flag(text, 'Their', 'x'), flag(text, 'the the', 'x'), flag(text, 'We really', 'x')], text, segs, { body: BODY },
  );
  const marks = issues.map((i) => ({ start: i.start, end: i.end, id: i.id, kind: i.kind }));
  const html = renderPreview(checkBody(BODY).tree!, { source: BODY, marks });
  const marked = [...html.matchAll(/<mark class="gr gr--grammar" data-g="(\d+)" tabindex="0" role="button">([^<]*)<\/mark>/g)].map((m) => [Number(m[1]), m[2]]);
  // "We really" overlaps "need have"? No — it comes first and they don't touch; it spans the <em>.
  assert.deepEqual(marked, [[1, 'We '], [1, 'really'], [2, 'need have'], [3, 'Their'], [4, 'the the']]);
  assert.ok(html.includes('<h2>A \u201cquoted\u201d heading</h2>'), 'quotes are still curled');
  assert.equal(renderPreview(checkBody(BODY).tree!, { source: BODY, marks: [] }), renderPreview(checkBody(BODY).tree!));
  // Taking the marks out leaves the page as it was.
  assert.equal(html.replace(/<mark[^>]*>|<\/mark>/g, ''), renderPreview(checkBody(BODY).tree!));
});

test('every entry on the site lines up with its own source', () => {
  const root = join(import.meta.dirname, '..', 'content', 'entries');
  let files = 0;
  let exact = 0;
  let inexact = 0;
  for (const trip of readdirSync(root, { withFileTypes: true })) {
    if (!trip.isDirectory()) continue;
    for (const name of readdirSync(join(root, trip.name))) {
      if (!name.endsWith('.mdx')) continue;
      const body = splitEntry(readFileSync(join(root, trip.name, name), 'utf8').replace(/\r\n/g, '\n')).body;
      const checked = checkBody(body);
      if (!checked.tree) continue;
      files++;
      const { text, segs, passages } = extract([{ id: 'body', text: body, mdx: true }], { body: checked.tree });
      assertExact(text, segs, { body });
      for (const g of segs) g.x ? exact += g.n : inexact += g.n;
      let end = 0;
      for (const g of segs) { assert.ok(g.p >= end, `${name}: segs in order, none overlapping`); end = g.p + g.n; }
      assert.equal(passages.map((p) => p.text).join('\n\n'), text);
    }
  }
  assert.ok(files > 250, `read ${files} entries`);
  assert.ok(exact > 100_000, `${exact} characters line up`);
  assert.ok(inexact / (exact + inexact) < 0.01, `${inexact} of ${exact + inexact} characters could not be lined up exactly`);
});
