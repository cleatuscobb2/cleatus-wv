import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURE_MARKER, makeOverview, makePage, makeSeries, makeVercel, fixtureSource } from './fixture.ts';

const end = '2026-12-22';
const sum = (rows: { value: number }[]) => rows.reduce((s, r) => s + r.value, 0);

test('makeOverview is deterministic', () => {
  assert.deepEqual(makeOverview(30, { end }), makeOverview(30, { end }));
});

test('every breakdown adds up to the views', () => {
  for (const d of [1, 7, 30, 90, 365] as const) {
    const o = makeOverview(d, { end });
    assert.ok(o.views > 0);
    assert.equal(o.days.length, d);
    assert.equal(o.days.reduce((s, x) => s + x.views, 0), o.views);
    for (const k of ['countries', 'referrers', 'devices', 'browsers', 'systems'] as const) assert.equal(sum(o[k]), o.views, `${d} ${k}`);
    assert.equal(o.pages.reduce((s, p) => s + p.views, 0), o.views);
  }
});

test('cities never exceed their country', () => {
  const o = makeOverview(30, { end });
  assert.ok(o.cities.length >= 26);
  const by: Record<string, number> = {};
  for (const c of o.cities) by[c.cc] = (by[c.cc] ?? 0) + c.value;
  for (const [cc, v] of Object.entries(by)) assert.ok(v <= (o.countries.find((c) => c.key === cc)?.value ?? 0), cc);
});

test('series match the rows they narrow', () => {
  const o = makeOverview(30, { end });
  const days = o.days.map((d) => d.day);
  const check = (kind: 'country' | 'source' | 'page', key: string, value: number) => {
    const s = makeSeries({ kind, key }, 30, { end });
    assert.equal(s.views, value, `${kind} ${key}`);
    assert.deepEqual(s.days.map((d) => d.day), days);
    assert.equal(s.days.reduce((a, d) => a + d.views, 0), s.views);
  };
  for (const c of o.countries) check('country', c.key, c.value);
  for (const r of o.referrers) check('source', r.key, r.value);
  for (const p of o.pages.slice(0, 5)) check('page', p.path, p.views);
  assert.equal(makeSeries({ kind: 'country', key: 'ZZ' }, 30, { end }).views, 0);
});

test("page detail stays inside the page's views", () => {
  const o = makeOverview(30, { end });
  for (const p of o.pages.slice(0, 5)) {
    const d = makePage(p.path, 30, { end });
    assert.equal(d.views, p.views);
    assert.ok(sum(d.countries) <= d.views);
    assert.ok(sum(d.cities) <= d.views);
    assert.equal(d.targets.length, 10);
    for (const c of ['phone', 'tablet', 'desktop']) {
      const n = d.heat[c].length;
      assert.ok(n >= 60 && n <= 200, `${c} ${n}`);
      assert.ok(d.heat[c].every((h) => h.y < 100));
    }
  }
});

test('every path has a title', () => {
  const o = makeOverview(30, { end });
  const paths = [
    ...o.pages.map((p) => p.path), ...o.journeys.flatMap((j) => [j.from, j.to]), ...o.landingPages.map((l) => l.key),
    ...Object.values(o.countryPages).flat().map((r) => r.key), ...Object.values(o.referrerLandings).flat().map((r) => r.key),
  ];
  for (const p of paths) assert.ok(o.titles[p], p);
});

test('the awkward text is in there', () => {
  const o = makeOverview(30, { end });
  assert.ok(Object.values(o.titles).some((t) => t.length >= 120));
  assert.ok(o.cities.some((c) => c.city === 'São Paulo'));
  assert.ok(o.searches.some((s) => s.q === "beth's visa"));
  assert.ok(o.referrers.some((r) => r.key.length >= 75 && r.key.length <= 80));
  assert.ok(o.referrers.some((r) => r.key === '(direct)'));
});

test('the empty variant counts nothing', () => {
  const o = makeOverview(30, { end, variant: 'empty' });
  assert.equal(o.views, 0);
  assert.deepEqual(o.countries, []);
  assert.ok(o.hours.every((row) => row.every((c) => c === 0)));
  assert.equal(o.days.length, 30);
  assert.equal(o.measuredSince, null);
  assert.deepEqual(o.spark, {});
});

test('the fixture is marked', () => {
  assert.equal(makeOverview(30, { end }).fixture, FIXTURE_MARKER);
});

test('it has every field the server sends', () => {
  const keys = ('days views visitors prevViews prevVisitors firstDay measuredSince landings pagesPerVisit avgSecs returning fresh countries cities ' +
    'countryPages referrers referrerLandings landingPages utm devices browsers systems widths screens languages colorScheme gaps visitCounts ' +
    'hours journeys searches pages insights titles tripOf entryCount spark').split(' ');
  const o = makeOverview(30, { end });
  for (const k of keys) assert.ok(k in o, k);
});

test('vercel and sources', async () => {
  const v = makeVercel(90, { end });
  assert.equal(v.status, 'ok');
  if (v.status === 'ok') { assert.equal(v.days, 30); assert.equal(v.series.length, 30); }
  const s = fixtureSource('full');
  assert.equal((await s.overview(7)).days.length, 7);
  await assert.rejects(fixtureSource('error').overview(7));
});
