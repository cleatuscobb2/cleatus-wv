import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-0123';
process.env.ADMIN_EMAILS = 'someone@example.com';

const { photoToken, readReceipt, signReceipt } = await import('./receipt.ts');
const { SESSION_COOKIE, sessionCookie, sessionSecondsLeft, verify } = await import('./session.ts');

const TOKEN = 'a'.repeat(40);
const photo = { kind: 'photo', token: TOKEN, bytes: 412_000, w: 2000, h: 1500 } as const;
const clip = { kind: 'clip', token: TOKEN, bytes: 88_383 } as const;
const first = { kind: 'first', token: TOKEN, bytes: 3_500_000, total: 9_000_000, w: 1280, h: 720, secs: 45.2, sound: true } as const;

test('a receipt comes back saying what was put in it', () => {
  assert.deepEqual(readReceipt(signReceipt(clip)), clip);
  assert.deepEqual(readReceipt(signReceipt({ ...clip, kind: 'rest' })), { ...clip, kind: 'rest' });
  assert.deepEqual(readReceipt(signReceipt(first)), first);
  assert.deepEqual(readReceipt(signReceipt(photo)), photo);
});

test('only a photograph’s receipt gives a photograph’s token', () => {
  assert.equal(photoToken(signReceipt(photo)), TOKEN);
  for (const r of [signReceipt(clip), signReceipt({ ...clip, kind: 'rest' }), signReceipt(first), TOKEN, `${signReceipt(photo)}x`, '', null, undefined]) {
    assert.equal(photoToken(r), null, String(r).slice(0, 40));
  }
});

test('the laptop’s own key outlives a fresh load of the file', async () => {
  const secret = process.env.SESSION_SECRET;
  delete process.env.SESSION_SECRET;
  try {
    const mine = signReceipt(photo);
    const again = await import(`./receipt.ts?again=${Date.now()}`) as typeof import('./receipt.ts');
    assert.notEqual(again.readReceipt, readReceipt);
    assert.deepEqual(again.readReceipt(mine), photo);
  } finally { process.env.SESSION_SECRET = secret; }
});

test('a changed receipt is worth nothing', () => {
  const [body, sig] = signReceipt(clip).split('.');
  const other = Buffer.from(JSON.stringify({ ...clip, bytes: 1 })).toString('base64url');
  const bad: unknown[] = [`${other}.${sig}`, `${body}.`, body, `${body}.${sig}.x`, `${body}.${sig.slice(0, -2)}`, '', null, undefined, 7, {}, 'x'.repeat(5000)];
  for (const r of bad) assert.equal(readReceipt(r), null, String(r).slice(0, 40));
});

test('a receipt signed with another key is refused', () => {
  const mine = signReceipt(clip);
  process.env.SESSION_SECRET = 'another-secret-another-secret-another-1';
  assert.equal(readReceipt(mine), null);
  // With no secret at all (the laptop) the server's own spare key does.
  delete process.env.SESSION_SECRET;
  assert.equal(readReceipt(mine), null);
  assert.deepEqual(readReceipt(signReceipt(clip)), clip);
  process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-0123';
  assert.deepEqual(readReceipt(mine), clip);
});

test('a receipt is no use as a session, nor a session as a receipt', () => {
  const session = sessionCookie('someone@example.com').split(';')[0].slice(SESSION_COOKIE.length + 1);
  assert.equal(readReceipt(session), null);
  assert.equal(verify(signReceipt(clip), 'session'), null);
  // Even claims that would do for a session, under a receipt's signature.
  const claims = signReceipt({ k: 'session', e: 'someone@example.com', x: Date.now() + 1e9 } as never);
  assert.equal(verify(claims, 'session'), null);
  assert.equal(sessionSecondsLeft(new Request('https://example.com', { headers: { cookie: `${SESSION_COOKIE}=${claims}` } })), 0);
});

test('the session’s own key signs no receipts, with or without the words ahead of the claim', () => {
  const secret = process.env.SESSION_SECRET!;
  const body = Buffer.from(JSON.stringify(clip)).toString('base64url');
  const sign = (key: string | Buffer, text: string) => `${body}.${createHmac('sha256', key).update(text).digest('base64url')}`;
  assert.equal(readReceipt(sign(secret, body)), null); // just as session.ts signs
  assert.equal(readReceipt(sign(secret, `upload-receipt:${body}`)), null);
  const own = createHmac('sha256', secret).update('upload-receipt-key').digest();
  assert.equal(readReceipt(sign(own, body)), null);
  assert.deepEqual(readReceipt(sign(own, `upload-receipt:${body}`)), clip);
});

test('a well-signed receipt still has to make sense', () => {
  const signed = (v: unknown) => signReceipt(v as never);
  for (const v of [null, [], {}, { ...clip, token: 'nope' }, { ...clip, bytes: -1 }, { ...clip, kind: 'photo' }, { ...photo, w: 0 }, { ...photo, h: '1500' }, { ...clip, kind: 'other' }, { ...first, total: undefined }, { ...first, secs: 0 }]) {
    let out: unknown;
    try { out = readReceipt(signed(v)); } catch (e) { assert.fail(`${JSON.stringify(v)}: ${e}`); }
    assert.equal(out, null, JSON.stringify(v));
  }
  const plain = Buffer.from('not json').toString('base64url');
  const own = createHmac('sha256', process.env.SESSION_SECRET!).update('upload-receipt-key').digest();
  const sig = createHmac('sha256', own).update(`upload-receipt:${plain}`).digest('base64url');
  assert.equal(readReceipt(`${plain}.${sig}`), null);
});
