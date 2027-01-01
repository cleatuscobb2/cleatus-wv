import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const TRIP = 'nepal-tibet-india-golden-triangle-2015';
const dir = `src/content/entries/${TRIP}`;
const stated = (trip: string) => Number(readFileSync(`src/content/trips/${trip}.mdx`, 'utf8').match(/^ {2}trekMiles: (\d+)$/m)?.[1] ?? 0);

test('the Annapurna miles are the ones its entries wrote down, 3 to 15 December', () => {
  const miles = readdirSync(dir).filter((f) => f.endsWith('.mdx')).flatMap((f) => {
    const s = readFileSync(`${dir}/${f}`, 'utf8');
    const day = s.match(/^date: (\S+)/m)![1];
    if (day < '2015-12-03' || day > '2015-12-15') return [];
    const m = s.match(/\b(\d+(?:\.\d+)?)\+? miles\b/);
    return m ? [Number(m[1])] : [];
  });
  assert.equal(miles.length, 8);
  assert.equal(stated(TRIP), Math.round(miles.reduce((a, b) => a + b, 0)));
});

test('only those two treks count towards the total', () => {
  const trips = readdirSync('src/content/trips').filter((f) => f.endsWith('.mdx')).map((f) => f.slice(0, -4));
  assert.deepEqual(trips.filter((t) => stated(t) > 0).sort(), ['k2pakistanseasia2024', TRIP]);
  assert.equal(trips.reduce((n, t) => n + stated(t), 0), 190);
});
