import { test } from 'node:test';
import assert from 'node:assert/strict';

// Set before session.ts reads them (it reads the environment on every call).
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-0123';
process.env.ADMIN_EMAILS = 'someone@example.com';

const { SESSION_COOKIE, SESSION_DAYS, sessionCookie, sessionSecondsLeft, currentUser } = await import('./session.ts');

const requestWith = (cookie?: string) =>
  new Request('https://example.com/admin', cookie ? { headers: { cookie } } : undefined);
/** `name=value` as a browser would send it back, without the attributes. */
const sent = (setCookie: string) => setCookie.split(';')[0];

test('a fresh session has its full thirty days left', () => {
  const left = sessionSecondsLeft(requestWith(sent(sessionCookie('someone@example.com'))));
  const full = SESSION_DAYS * 86_400;
  assert.ok(left <= full && left > full - 60, `expected about ${full}, got ${left}`);
});

test('no cookie, an empty one, or a forged one has no time left', () => {
  assert.equal(sessionSecondsLeft(requestWith()), 0);
  assert.equal(sessionSecondsLeft(requestWith(`${SESSION_COOKIE}=`)), 0);
  assert.equal(sessionSecondsLeft(requestWith(`${SESSION_COOKIE}=abc.def`)), 0);
  const real = sent(sessionCookie('someone@example.com'));
  assert.equal(sessionSecondsLeft(requestWith(`${real}x`)), 0);
});

test('someone taken off the list has no time left, whatever their cookie says', () => {
  const cookie = sent(sessionCookie('gone@example.com'));
  assert.equal(sessionSecondsLeft(requestWith(cookie)), 0);
  assert.equal(currentUser(requestWith(cookie)), null);
});

test('time left and being signed in always agree', () => {
  const ok = requestWith(sent(sessionCookie('someone@example.com')));
  assert.equal(sessionSecondsLeft(ok) > 0, currentUser(ok) !== null);
  const not = requestWith('other=1');
  assert.equal(sessionSecondsLeft(not) > 0, currentUser(not) !== null);
});
