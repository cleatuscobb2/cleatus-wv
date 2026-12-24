import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SYSTEM_PROMPT, DEFAULT_MODEL, buildRequest, checkWithClaude, chunkPassages, claudeConfigured, matchesFromReply,
} from './grammar-claude.ts';

const passages = [
  { text: 'Sunset over the the bay', offset: 0 },
  { text: 'We need have the grammar checked. We need have it twice.', offset: 24 },
];
const item = (over: Record<string, unknown>) => ({
  passage: 0, text: 'the the', before: 'Sunset over ', fix: 'the', why: 'The word is doubled.', kind: 'grammar', ...over,
});

test('the request names the model, carries the prompt, numbers the passages and asks for a schema', () => {
  const body = buildRequest(passages, 'claude-haiku-5-5');
  assert.equal(body.model, 'claude-haiku-5-5');
  assert.equal(body.system, SYSTEM_PROMPT);
  assert.match(SYSTEM_PROMPT, /never rewrite/i);
  assert.ok(body.max_tokens > 0 && body.max_tokens <= 16000);
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.equal(body.output_config.format.schema.additionalProperties, false);
  const sent = JSON.parse(body.messages[0].content.split('\n\n')[1]);
  assert.deepEqual(sent.passages.map((p: { id: number }) => p.id), [0, 1]);
  assert.equal(sent.passages[0].text, passages[0].text);
  assert.equal(DEFAULT_MODEL, 'claude-haiku-5-5');
});

test('GRAMMAR_MODEL overrides the default model', () => {
  const was = process.env.GRAMMAR_MODEL;
  process.env.GRAMMAR_MODEL = 'claude-sonnet-5-5';
  try {
    assert.equal(buildRequest(passages).model, 'claude-sonnet-5-5');
  } finally {
    if (was === undefined) delete process.env.GRAMMAR_MODEL; else process.env.GRAMMAR_MODEL = was;
  }
});

test('a mistake lands in the right passage with a document offset', () => {
  const [m] = matchesFromReply({ mistakes: [item({})] }, passages);
  assert.equal(m.offset, 'Sunset over '.length);
  assert.equal(m.length, 7);
  assert.deepEqual(m.replacements, ['the']);
  assert.equal(m.rule, 'claude');
  const whole = passages[0].text;
  assert.equal(whole.slice(m.offset, m.offset + m.length), 'the the');

  const [n] = matchesFromReply(
    { mistakes: [item({ passage: 1, text: 'need have', before: 'We ', fix: 'need to have' })] }, passages);
  assert.equal(n.offset, 24 + 3);
});

test('the second occurrence is found from its context', () => {
  const [m] = matchesFromReply(
    { mistakes: [item({ passage: 1, text: 'need have', before: 'checked. We ', fix: 'need to have' })] }, passages);
  assert.equal(m.offset, 24 + passages[1].text.indexOf('need have', 10));
  assert.equal(passages[1].text.slice(m.offset - 24, m.offset - 24 + m.length), 'need have');
});

test('a repeat with no usable context is ambiguous and dropped; a unique one needs no context', () => {
  assert.deepEqual(
    matchesFromReply({ mistakes: [item({ passage: 1, text: 'need have', before: 'nowhere ', fix: 'x' })] }, passages), []);
  assert.equal(
    matchesFromReply({ mistakes: [item({ before: 'wrong context', })] }, passages).length, 1);
});

test('items that cannot be trusted are dropped, and one bad item never throws', () => {
  const good = item({});
  const reply = {
    mistakes: [
      item({ text: 'not in the passage' }),
      item({ fix: 'the the' }),
      item({ text: '' }),
      item({ fix: '' }),
      item({ fix: '   ' }),
      item({ passage: 7 }),
      item({ passage: -1 }),
      item({ passage: '0' }),
      item({ passage: 0.5 }),
      item({ text: 12 }),
      item({ fix: null }),
      null, 'text', 42, [],
      good,
      item({ text: 'the bay', before: 'the ', fix: 'a bay' }), // overlaps the kept item
    ],
  };
  const out = matchesFromReply(reply, passages);
  assert.equal(out.length, 1);
  assert.equal(out[0].offset, 12);
});

test('junk replies give nothing, and odd kind or why are tolerated', () => {
  for (const junk of [null, undefined, 'x', 3, [], {}, { mistakes: 'no' }, { mistakes: {} }]) {
    assert.deepEqual(matchesFromReply(junk, passages), []);
  }
  const [m] = matchesFromReply({ mistakes: [item({ kind: 'name', why: 5 })] }, passages);
  assert.equal(m.kind, 'grammar');
  assert.match(m.message, /the the/);
});

test('results come back in document order', () => {
  const out = matchesFromReply({
    mistakes: [
      item({ passage: 1, text: 'need have', before: 'We ', fix: 'need to have' }),
      item({}),
    ],
  }, passages);
  assert.deepEqual(out.map((m) => m.offset), [12, 27]);
});

test('big entries are split at passage boundaries', () => {
  const ps = ['a'.repeat(60), 'b'.repeat(60), '   ', 'c'.repeat(60)].map((text, i) => ({ text, offset: i * 100 }));
  const chunks = chunkPassages(ps, 130);
  assert.deepEqual(chunks.map((c) => c.length), [2, 1]);
  assert.equal(chunkPassages([{ text: 'x'.repeat(500), offset: 0 }], 100).length, 1);
  assert.deepEqual(chunkPassages([]), []);
});

test('claudeConfigured follows ANTHROPIC_API_KEY', () => {
  const was = process.env.ANTHROPIC_API_KEY;
  try {
    delete process.env.ANTHROPIC_API_KEY;
    assert.equal(claudeConfigured(), false);
    process.env.ANTHROPIC_API_KEY = '   ';
    assert.equal(claudeConfigured(), false);
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    assert.equal(claudeConfigured(), true);
  } finally {
    if (was === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = was;
  }
});

async function withFetch<T>(
  impl: (url: string, init: RequestInit) => Promise<Response>,
  run: () => Promise<T>,
): Promise<T> {
  const realFetch = globalThis.fetch;
  const was = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'sk-test-secret';
  globalThis.fetch = ((u: string | URL | Request, i: RequestInit) => impl(String(u), i)) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = realFetch;
    if (was === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = was;
  }
}
const JSON_HEADERS = { 'content-type': 'application/json' };
const reply = (text: string, extra: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({
      id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-haiku-5-5',
      content: [{ type: 'text', text }], stop_reason: 'end_turn', ...extra,
    }),
    { status: 200, headers: JSON_HEADERS },
  );
/** An error answer that tells the library to try again at once, so the tests don't wait. */
const refuse = (status: number, type: string) =>
  new Response(JSON.stringify({ type: 'error', error: { type, message: 'sk-test-secret Sunset' } }), {
    status, headers: { ...JSON_HEADERS, 'retry-after-ms': '1' },
  });

test('checkWithClaude: a good reply becomes matches, and the call is shaped right', async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const out = await withFetch(
    async (url, init) => { seen = { url, init }; return reply(JSON.stringify({ mistakes: [item({})] })); },
    () => checkWithClaude(passages),
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].offset, 12);
  assert.equal(seen!.url, 'https://api.anthropic.com/v1/messages');
  const headers = new Headers(seen!.init.headers as HeadersInit);
  assert.match(`${headers.get('x-api-key')} ${headers.get('authorization')}`, /sk-test-secret/);
  assert.equal(headers.get('anthropic-version'), '2026-10-21');
  const body = JSON.parse(seen!.init.body as string);
  assert.equal(body.model, 'claude-haiku-5-5');
  assert.equal(body.output_config.effort, 'low');
  assert.equal(body.output_config.format.type, 'json_schema');
  for (const gone of ['temperature', 'top_p', 'top_k', 'thinking', 'stream']) assert.ok(!(gone in body), gone);
});

test('checkWithClaude: several requests for a long entry, offsets stay document-wide', async () => {
  const long = [
    { text: 'a '.repeat(7000) + 'Sunset over the the bay', offset: 100 },
    { text: 'Sunset over the the bay', offset: 20000 },
  ];
  let calls = 0;
  const out = await withFetch(
    async () => { calls++; return reply(JSON.stringify({ mistakes: [item({ passage: 0 })] })); },
    () => checkWithClaude(long),
  );
  assert.equal(calls, 2);
  assert.deepEqual(out.map((m) => m.offset), [100 + 14000 + 12, 20012]);
});

test('checkWithClaude: an error answer becomes a short reason, after one more try where that can help', async () => {
  const cases: [number, string, string, number][] = [
    [429, 'rate_limit_error', 'Claude is busy just now', 2],
    [529, 'overloaded_error', 'Claude is busy just now', 2],
    [500, 'api_error', 'Claude answered 500', 2],
    [401, 'authentication_error', 'Claude did not accept the key', 1],
    [402, 'billing_error', 'the Anthropic account needs credit', 1],
    [403, 'permission_error', 'the key may not use this model', 1],
    [404, 'not_found_error', 'Claude does not know the model that is set', 1],
    [400, 'invalid_request_error', 'Claude answered 400', 1],
  ];
  for (const [status, type, message, tries] of cases) {
    let calls = 0;
    await withFetch(async () => { calls++; return refuse(status, type); }, async () => {
      await assert.rejects(checkWithClaude(passages), { message });
    });
    assert.equal(calls, tries, `${status} tries`);
  }
});

test('checkWithClaude: bad replies throw, and never echo the writing or the key', async () => {
  const bads = [
    () => reply('this is not json'),
    () => reply(''),
    () => new Response('<html>', { status: 200 }),
    () => new Response('{"content":"Sunset"}', { status: 200, headers: JSON_HEADERS }),
    () => reply('{"mistakes":[]}', { stop_reason: 'max_tokens' }),
    () => reply('{"mistakes":[]}', { stop_reason: 'refusal' }),
    () => reply('{"mistakes":[]}', { stop_reason: 'schema_enforcement_failed' }),
  ];
  for (const bad of bads) {
    await withFetch(async () => bad(), async () => {
      await assert.rejects(checkWithClaude(passages), (e: Error) => {
        assert.ok(!e.message.includes('Sunset') && !e.message.includes('sk-test'), e.message);
        assert.ok(e.message.length < 60, e.message);
        return true;
      });
    });
  }
});

test('checkWithClaude: a network failure and a missing key both throw', async () => {
  await withFetch(async () => { throw new TypeError('fetch failed sk-test-secret'); }, async () => {
    await assert.rejects(checkWithClaude(passages), { message: 'Could not reach Claude' });
  });
  const was = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    await assert.rejects(checkWithClaude(passages), /key/i);
  } finally {
    if (was !== undefined) process.env.ANTHROPIC_API_KEY = was;
  }
});

test('checkWithClaude: giving up on the caller’s signal reads as taking too long', async () => {
  const gone = new AbortController();
  await withFetch(
    (_url, init) => new Promise<Response>((_ok, fail) => {
      init.signal?.addEventListener('abort', () => fail(new DOMException('aborted', 'AbortError')));
      setTimeout(() => gone.abort(), 5);
    }),
    async () => {
      await assert.rejects(checkWithClaude(passages, gone.signal), { message: 'Claude took too long to answer' });
    },
  );
});

test('checkWithClaude: an empty list makes no request', async () => {
  let calls = 0;
  const out = await withFetch(async () => { calls++; return reply('{}'); }, () => checkWithClaude([]));
  assert.deepEqual(out, []);
  assert.equal(calls, 0);
});
