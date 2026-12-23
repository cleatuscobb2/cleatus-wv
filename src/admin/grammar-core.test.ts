import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chunk, fromLanguageTool, isDictionary, keepable, keyOf, locate, shift, stillThere, withoutKept,
  type Match, type Seg,
} from './grammar-core.ts';

const match = (text: string, flagged: string, over: Partial<Match> = {}, nth = 0): Match => {
  let at = -1;
  for (let k = 0; k <= nth; k++) at = text.indexOf(flagged, at + 1);
  assert.ok(at >= 0, `"${flagged}" is in the text`);
  return { offset: at, length: flagged.length, message: 'm', replacements: ['fixed'], kind: 'grammar', rule: 'R', ...over };
};
/** One box whose text is the reading text, exactly. */
const whole = (text: string, f = 'body'): Seg[] => [{ p: 0, n: text.length, f, s: 0, m: text.length, x: true }];

test('locate places a match on the same characters of the box, and it can be fixed with one tap', () => {
  const text = 'We need have the grammar checked.';
  const [i] = locate([match(text, 'need have', { replacements: ['need to have'] })], text, whole(text), { body: text });
  assert.deepEqual([i.field, i.start, i.end, i.text, i.fixable], ['body', 3, 12, 'need have', true]);
  assert.deepEqual(i.replacements, ['need to have']);
  assert.equal(i.before, 'We ');
  assert.equal(i.after, ' the grammar checked.');
});

test('locate follows the map when the box has more in it than the reading text', () => {
  // Box: "We *really* need it"  →  read as "We really need it"
  const source = 'We *really* need it';
  const text = 'We really need it';
  const segs: Seg[] = [
    { p: 0, n: 3, f: 'body', s: 0, m: 3, x: true },
    { p: 3, n: 6, f: 'body', s: 4, m: 6, x: true },
    { p: 9, n: 8, f: 'body', s: 11, m: 8, x: true },
  ];
  const [word] = locate([match(text, 'really')], text, segs, { body: source });
  assert.deepEqual([word.start, word.end, word.fixable], [4, 10, true]);
  assert.equal(source.slice(word.start, word.end), 'really');

  // A phrase that runs across the * can be shown but not swapped in one tap.
  const [across] = locate([match(text, 'We really')], text, segs, { body: source });
  assert.deepEqual([across.start, across.end, across.fixable], [0, 10, false]);
});

test('locate treats a line break in the box as the space it reads as', () => {
  const source = 'the\nthe end';
  const text = 'the the end';
  const [i] = locate([match(text, 'the the', { replacements: ['the'] })], text, whole(text), { body: source });
  assert.deepEqual([i.start, i.end, i.fixable], [0, 7, true]);
});

test('locate never offers a one-tap fix where the box and the reading text differ', () => {
  // "Q&amp;A tme" reads "Q&A tme": the & is one character standing for five.
  const source = 'Q&amp;A tme';
  const text = 'Q&A tme';
  const segs: Seg[] = [
    { p: 0, n: 1, f: 'body', s: 0, m: 1, x: true },
    { p: 1, n: 1, f: 'body', s: 1, m: 5, x: false },
    { p: 2, n: 5, f: 'body', s: 6, m: 5, x: true },
  ];
  const [amp] = locate([match(text, 'Q&A')], text, segs, { body: source });
  assert.deepEqual([amp.start, amp.end, amp.fixable], [0, 7, false]);
  const [typo] = locate([match(text, 'tme')], text, segs, { body: source });
  assert.deepEqual([source.slice(typo.start, typo.end), typo.fixable], ['tme', true]);
});

test('locate drops what it cannot place', () => {
  const text = 'one two\n\nthree four';
  const segs: Seg[] = [
    { p: 0, n: 3, f: 'a', s: 0, m: 3, x: true }, // "one"; " two" is not covered (code, say)
    { p: 9, n: 10, f: 'b', s: 0, m: 10, x: true },
  ];
  const sources = { a: 'one `two`', b: 'three four' };
  assert.equal(locate([match(text, 'two')], text, segs, sources).length, 0, 'outside every seg');
  assert.equal(locate([match(text, 'one two')], text, segs, sources).length, 0, 'runs off a seg');
  assert.equal(locate([{ ...match(text, 'one'), length: 14 }], text, segs, sources).length, 0, 'spans two boxes');
  assert.equal(locate([{ ...match(text, 'three'), length: 0 }], text, segs, sources).length, 0, 'empty');
  assert.equal(locate([{ ...match(text, 'three'), offset: 1.5 }], text, segs, sources).length, 0, 'not a position');
  assert.equal(locate([match(text, 'three')], text, segs, { a: 'one' }).length, 0, 'no such box');
  assert.equal(locate([{ ...match(text, 'four'), length: 99 }], text, segs, sources).length, 0, 'past the end');
});

test('locate keeps the first of two overlapping matches and numbers what it keeps', () => {
  const text = 'their going their';
  const out = locate([match(text, 'their', {}, 1), match(text, 'their going'), match(text, 'going')], text, whole(text), { body: text });
  assert.deepEqual(out.map((i) => [i.id, i.text]), [[1, 'their going'], [2, 'their']]);
});

test('locate drops replacements that could break the page', () => {
  const text = 'a teh b';
  const risky = ['the', '<b>', '{x}', 'a\\b', 'two\nlines', 'teh', 'the', 'say "the"', '', 'fourth'];
  const [plain] = locate([match(text, 'teh', { replacements: risky })], text, whole(text), { body: text });
  assert.deepEqual(plain.replacements, ['the', 'say "the"', '']);
  const quoted: Seg[] = [{ ...whole(text)[0], q: '"' }];
  const [caption] = locate([match(text, 'teh', { replacements: risky })], text, quoted, { body: text });
  assert.deepEqual(caption.replacements, ['the', '', 'fourth']);
});

test('in a caption, the quote mark that would end it is the one that is kept out', () => {
  const text = 'Beths hat';
  const fixes = { replacements: ["Beth's", 'Beth’s', 'the "Beth"'] };
  const inside = (q: string): Seg[] => [{ ...whole(text)[0], q }];
  const [single] = locate([match(text, 'Beths', fixes)], text, inside("'"), { body: text });
  assert.deepEqual(single.replacements, ['Beth’s', 'the "Beth"']);
  const [double] = locate([match(text, 'Beths', fixes)], text, inside('"'), { body: text });
  assert.deepEqual(double.replacements, ["Beth's", 'Beth’s']);
});

test('a fix may not turn the start of a line into something the page would run or lay out', () => {
  const fixesFor = (source: string, flagged: string, replacements: string[]) =>
    locate([match(source, flagged, { replacements })], source, whole(source), { body: source })[0].replacements;
  // `export …` or `import …` at the start of a line is code to MDX, and the build fails on it.
  assert.deepEqual(fixesFor('exprot prices rose', 'exprot', ['export', 'Export', 'expert']), ['Export', 'expert']);
  assert.deepEqual(fixesFor('Intro.\n\nimprot duty rose', 'improt', ['import', 'imports']), ['imports']);
  assert.deepEqual(fixesFor('We export tea', 'We ', ['', 'They ']), ['They ']);
  // …but only there.
  assert.deepEqual(fixesFor('We exprot tea', 'exprot', ['export']), ['export']);
  // A heading, a list and a numbered list.
  assert.deepEqual(fixesFor('No 1 on the list', 'No', ['#', 'Number']), ['Number']);
  assert.deepEqual(fixesFor('– a dash to begin', '–', ['-', '—']), ['—']);
  assert.deepEqual(fixesFor('1, then two', '1,', ['1.', 'One,']), ['One,']);
  // Inside a quote too: the marker is not what the line starts with.
  assert.deepEqual(fixesFor('> exprot prices', 'exprot', ['export', 'expert']), ['expert']);
});

test('a fix may not bring in markup the flagged words did not have', () => {
  const text = 'so good, 5 * stars';
  const [plain] = locate([match(text, 'good', { replacements: ['*good*', '_good_', '`good`', '[good]', 'go|od', '~good~', 'great'] })], text, whole(text), { body: text });
  assert.deepEqual(plain.replacements, ['great']);
  const [kept] = locate([match(text, '5 * stars', { replacements: ['5 * star', '5 ** stars'] })], text, whole(text), { body: text });
  assert.deepEqual(kept.replacements, ['5 * star', '5 ** stars']);
});

test('text that starts on an escaped character is shown but not fixed with one tap', () => {
  // Box: "five \\*stars"  →  read as "five *stars"
  const source = 'five \\*stars';
  const text = 'five *stars';
  const segs: Seg[] = [
    { p: 0, n: 5, f: 'body', s: 0, m: 5, x: true },
    { p: 5, n: 6, f: 'body', s: 6, m: 6, x: true },
  ];
  const [escaped] = locate([match(text, '*stars', { replacements: ['stars'] })], text, segs, { body: source });
  assert.equal(escaped.fixable, false);
  const [after] = locate([match(text, 'stars', { replacements: ['star'] })], text, segs, { body: source });
  assert.equal(after.fixable, true);
});

test('context stops at the edges of the block', () => {
  const text = 'First block.\n\nSecond teh block.\n\nThird.';
  const [i] = locate([match(text, 'teh')], text, whole(text), { body: text });
  assert.equal(i.before, 'Second ');
  assert.equal(i.after, ' block.');
});

test('stillThere notices when the flagged text has been changed', () => {
  assert.equal(stillThere({ start: 2, end: 5, text: 'teh' }, 'a teh b'), true);
  assert.equal(stillThere({ start: 2, end: 5, text: 'teh' }, 'a the b'), false);
  assert.equal(stillThere({ start: 0, end: 7, text: 'the the' }, 'the\nthe'), true);
});

test('shift moves, keeps or drops ranges across an edit', () => {
  const before = 'aaa teh bbb teh ccc';
  const items = [
    { field: 'body', start: 4, end: 7, id: 1 },
    { field: 'body', start: 12, end: 15, id: 2 },
    { field: 'title', start: 12, end: 15, id: 3 },
  ];
  // Replace "bbb" with "B".
  const after = 'aaa teh B teh ccc';
  assert.deepEqual(shift(items, 'body', before, after), [
    { field: 'body', start: 4, end: 7, id: 1 },
    { field: 'body', start: 10, end: 13, id: 2 },
    { field: 'title', start: 12, end: 15, id: 3 },
  ]);
  // Fix the first one: it is dropped, the second follows.
  assert.deepEqual(shift(items, 'body', before, 'aaa the bbb teh ccc').map((i) => i.id), [2, 3]);
  // Nothing changed.
  assert.equal(shift(items, 'body', before, before), items);
});

test('shift drops a range when a letter is typed against it, not when a space is', () => {
  const item = [{ field: 'body', start: 4, end: 7 }];
  assert.equal(shift(item, 'body', 'aaa teh bbb', 'aaa tehs bbb').length, 0, 'a letter on the end');
  assert.equal(shift(item, 'body', 'aaa teh bbb', 'aaa xteh bbb').length, 0, 'a letter on the front');
  assert.deepEqual(shift(item, 'body', 'aaa teh bbb', 'aaa teh, bbb'), item, 'punctuation after');
  assert.deepEqual(shift(item, 'body', 'aaa teh bbb', 'aaa  teh bbb'), [{ field: 'body', start: 5, end: 8 }], 'a space before');
  assert.equal(shift(item, 'body', 'aaa teh bbb', 'aaa tehbbb').length, 0, 'joined to the next word');
});

test('keyOf tells two spots apart', () => {
  const a = { rule: 'R', text: 'teh', before: 'see ', after: ' cat' };
  assert.notEqual(keyOf(a), keyOf({ ...a, after: ' dog' }));
  assert.equal(keyOf(a), keyOf({ ...a }));
});

test('keepable makes a word of what it is given, or refuses', () => {
  assert.equal(keepable(' Sa '), 'sa');
  assert.equal(keepable('Bánh'), 'bánh');
  assert.equal(keepable('tuk-tuk'), 'tuk-tuk');
  assert.equal(keepable('O’Brien'), "o'brien");
  for (const bad of ['', '   ', 'two words', '<b>', 'a'.repeat(61), 42, null, '-x']) assert.equal(keepable(bad), null);
});

test('only a word the dictionary did not know can be remembered', () => {
  assert.equal(isDictionary('MORFOLOGIK_RULE_EN_US'), true);
  assert.equal(isDictionary('MODAL_OF'), false);
  assert.equal(isDictionary('claude'), false);
  const items = [
    { kind: 'name' as const, rule: 'MORFOLOGIK_RULE_EN_US', text: 'Sa' },
    { kind: 'spelling' as const, rule: 'MORFOLOGIK_RULE_EN_US', text: 'alot' },
    { kind: 'grammar' as const, rule: 'YOUR', text: 'Sa' },
  ];
  assert.deepEqual(withoutKept(items, ['sa']).map((i) => i.rule + i.text), ['MORFOLOGIK_RULE_EN_USalot', 'YOURSa']);
  assert.equal(withoutKept(items, []), items);
});

test('chunk splits at blank lines and keeps every position', () => {
  const blocks = Array.from({ length: 40 }, (_, i) => `Block ${i} ${'word '.repeat(20)}end.`);
  const text = blocks.join('\n\n');
  const pieces = chunk(text, 1000);
  assert.ok(pieces.length > 3);
  for (const p of pieces) {
    assert.ok(p.text.length <= 1000);
    assert.equal(text.slice(p.offset, p.offset + p.text.length), p.text);
    assert.ok(p.text.startsWith('Block '), 'starts on a block');
    assert.ok(p.text.endsWith('end.'), 'ends on a block');
  }
  assert.equal(pieces.map((p) => p.text).join('\n\n'), text);
  assert.deepEqual(chunk('short'), [{ text: 'short', offset: 0 }]);
  assert.deepEqual(chunk(''), []);
  // One block longer than the limit still goes, cut at a space.
  const long = chunk('x'.repeat(700) + ' ' + 'y'.repeat(700), 1000);
  assert.deepEqual(long.map((p) => [p.offset, p.text.length]), [[0, 700], [701, 700]]);
});

const lt = (text: string, flagged: string, id: string, category: string, issueType: string, replacements: string[] = [], nth = 0) => {
  let at = -1;
  for (let k = 0; k <= nth; k++) at = text.indexOf(flagged, at + 1);
  return { offset: at, length: flagged.length, message: `About ${flagged}.`, replacements: replacements.map((value) => ({ value })), rule: { id, issueType, category: { id: category } } };
};

test('fromLanguageTool keeps mistakes and leaves style and typography alone', () => {
  const text = 'We was tired... it was very unique. I have alot. We gonna go , ok.  Two spaces.';
  const reply = {
    matches: [
      lt(text, 'was', 'PERS_PRONOUN_AGREEMENT', 'GRAMMAR', 'grammar', ['were']),
      lt(text, '...', 'EN_ELLIPSIS', 'TYPOGRAPHY', 'typographical', [' . . .']),
      lt(text, 'very unique', 'VERY_UNIQUE', 'REDUNDANCY', 'style', ['unique']),
      lt(text, 'alot', 'MORFOLOGIK_RULE_EN_US', 'TYPOS', 'misspelling', ['a lot', 'lot']),
      lt(text, 'gonna', 'GONNA', 'STYLE', 'style', ['going to']),
      lt(text, ' ,', 'COMMA_PARENTHESIS_WHITESPACE', 'TYPOGRAPHY', 'whitespace', [',']),
      lt(text, '  ', 'CONSECUTIVE_SPACES', 'TYPOGRAPHY', 'typographical', [' ']),
    ],
  };
  const out = fromLanguageTool(reply, text, 100);
  assert.deepEqual(out.map((m) => [text.slice(m.offset - 100, m.offset - 100 + m.length), m.kind, m.replacements[0]]), [
    ['was', 'grammar', 'were'],
    ['alot', 'spelling', 'a lot'],
    [' ,', 'punctuation', ','],
  ]);
  assert.equal(out[0].message, 'About was.');
  assert.equal(out[1].rule, 'MORFOLOGIK_RULE_EN_US');
});

test('fromLanguageTool sets names and foreign words apart from typos', () => {
  const text = 'We went to Sapa and ate bánh. Teh food was great. NASA called. Skardu was next.\nAskole at dawn';
  const spell = (w: string, nth = 0) => lt(text, w, 'MORFOLOGIK_RULE_EN_US', 'TYPOS', 'misspelling', [], nth);
  const out = fromLanguageTool({ matches: [spell('Sapa'), spell('bánh'), spell('Teh'), spell('NASA'), spell('Skardu'), spell('Askole')] }, text);
  assert.deepEqual(out.map((m) => m.kind), ['name', 'name', 'spelling', 'name', 'spelling', 'spelling']);
  // A wrong word is never a "name", whatever it looks like.
  const wrong = fromLanguageTool({ matches: [lt(text, 'Sapa', 'YOUR', 'CONFUSED_WORDS', 'misspelling')] }, text);
  assert.equal(wrong[0].kind, 'grammar');
});

test('fromLanguageTool is careful with a reply it does not understand', () => {
  assert.throws(() => fromLanguageTool({}, 'x'));
  assert.throws(() => fromLanguageTool(null, 'x'));
  assert.throws(() => fromLanguageTool('rate limited', 'x'));
  const out = fromLanguageTool({
    matches: [
      null,
      { offset: 0, length: 99, rule: { id: 'X' } },
      { offset: -1, length: 1 },
      { offset: 0.5, length: 1 },
      { offset: 0, length: 0 },
      { offset: 0, length: 1 },
    ],
  }, 'x y');
  assert.deepEqual(out, [{ offset: 0, length: 1, message: 'This may be a mistake.', replacements: [], kind: 'grammar', rule: 'languagetool' }]);
});
