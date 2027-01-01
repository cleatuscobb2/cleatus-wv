import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { TREKS, trekList } from '../data/treks.ts';

const flat = (s: string) => s.replace(/\s+/g, ' ');
const stated = (trip: string) => Number(readFileSync(`src/content/trips/${trip}.mdx`, 'utf8').match(/^ {2}trekMiles: (\d+)$/m)?.[1] ?? 0);
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

test('each distance is written in the entry it names', () => {
  for (const t of TREKS.filter((x) => x.source)) {
    const s = flat(readFileSync(`src/content/entries/${t.trip}/${t.source!.entry}.mdx`, 'utf8'));
    assert.ok(s.includes(t.source!.text), `${t.name}: "${t.source!.text}" isn't in ${t.source!.entry}`);
    const [, n, unit] = t.source!.text.match(/(\d+) (mile|km)/)!;
    assert.equal(t.miles, unit === 'km' ? Math.round(Number(n) * 0.621371) : Number(n), t.name);
  }
});

test('the Annapurna miles are the ones its entries wrote down, 3 to 15 December', () => {
  const annapurna = TREKS.find((t) => !t.source)!;
  const dir = `src/content/entries/${annapurna.trip}`;
  const miles = readdirSync(dir).filter((f) => f.endsWith('.mdx')).flatMap((f) => {
    const s = readFileSync(`${dir}/${f}`, 'utf8');
    const day = s.match(/^date: (\S+)/m)![1];
    if (day < '2015-12-03' || day > '2015-12-15') return [];
    const m = s.match(/\b(\d+(?:\.\d+)?)\+? miles\b/);
    return m ? [Number(m[1])] : [];
  });
  assert.equal(miles.length, 8);
  assert.equal(annapurna.miles, Math.round(sum(miles)));
});

test("every trip's trek miles are the sum of its treks", () => {
  const trips = readdirSync('src/content/trips').filter((f) => f.endsWith('.mdx')).map((f) => f.slice(0, -4));
  for (const trip of trips) assert.equal(stated(trip), sum(TREKS.filter((t) => t.trip === trip).map((t) => t.miles)), trip);
  assert.equal(sum(trips.map(stated)), 332);
});

test('the list reads as a sentence, longest first', () => {
  assert.equal(trekList([{ name: 'b', miles: 2 }, { name: 'a', miles: 9 }, { name: 'c', miles: 1 }]), 'a (9), b (2) and c (1)');
  assert.equal(trekList([{ name: 'a', miles: 9 }]), 'a (9)');
});
