/** Who may leave a comment, and how many. The entries and the counter store are pretend; nothing leaves this machine. */
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

process.env.KV_REST_API_URL = 'https://kv.example';
process.env.KV_REST_API_TOKEN = 'x';
delete process.env.TURNSTILE_SECRET_KEY;
delete process.env.ADMIN_EMAILS;

// Astro's own module isn't there outside a build: thirty published entries of one trip stand in for it.
const entries = `export const getCollection = async () => Array.from({ length: 30 }, (_, i) => ({ id: 'a-trip/day-' + (i + 1), data: { trip: { id: 'a-trip' } } }));`;
registerHooks({
  resolve: (name, context, next) => (name === 'astro:content'
    ? { url: `data:text/javascript,${encodeURIComponent(entries)}`, shortCircuit: true }
    : next(name, context)),
});
const { submit } = await import('./comments.ts');

let counts = new Map<string, number>();
let queue = new Map<string, string>();
beforeEach(() => { counts = new Map(); queue = new Map(); });
const real = globalThis.fetch;
after(() => { globalThis.fetch = real; });
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  assert.equal(new URL(String(input)).host, 'kv.example');
  const run = ([op, key, ...args]: string[]) => {
    if (op === 'INCR') { counts.set(key, (counts.get(key) ?? 0) + 1); return counts.get(key); }
    if (op === 'HLEN') return queue.size;
    if (op === 'HSET') { queue.set(args[0], args[1]); return 1; }
    return 'OK';
  };
  const body = JSON.parse(String(init?.body));
  return new Response(JSON.stringify(Array.isArray(body[0]) ? body.map((c: string[]) => ({ result: run(c) })) : { result: run(body) }));
}) as typeof fetch;

const comment = (n: number, ip = '203.0.113.7') => submit({
  entry: `a-trip/day-${n}`, name: 'A reader', body: `Comment ${n}`, website: '', took: '', turnstile: '', ip,
});

test('a reader going through a whole trip can comment on every entry', async () => {
  for (let n = 1; n <= 30; n++) assert.equal(await comment(n), 'sent', `comment ${n}`);
  assert.equal(queue.size, 30);
});

test('one address still cannot flood the queue, and does not shut anyone else out', async () => {
  for (let i = 0; i < 100; i++) await comment(1 + (i % 30));
  assert.equal(queue.size, 30);
  assert.equal(await comment(1), 'later');
  assert.equal(await comment(1, '198.51.100.4'), 'sent');
});
