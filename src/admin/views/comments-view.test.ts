import { test } from 'node:test';
import assert from 'node:assert/strict';
import { badgeLabel, badgedNote, chosenIds, confirmBadge, confirmDelete, confirmLoseReply, confirmTakeDown, earlierThan, confirmTrust, labelFor, publishedNote, repliedNote, startOf, takenDownNote, trustedNote } from './comments-view.ts';

test('the buttons say how many are ticked, and nothing when none are', () => {
  assert.equal(labelFor('Publish', 0), 'Publish selected');
  assert.equal(labelFor('Delete', 2), 'Delete selected (2)');
});

test('deleting asks about one comment or several', () => {
  assert.equal(confirmDelete(1), 'Delete 1 comment for good? They are not kept anywhere.');
  assert.equal(confirmDelete(3), 'Delete 3 comments for good? They are not kept anywhere.');
});

test('taking a comment down says how many replies go with it', () => {
  assert.match(confirmTakeDown(0), /^Take this comment off the site\? It is removed/);
  assert.match(confirmTakeDown(1), /^Take this comment off the site, and the reply under it\? They are removed/);
  assert.match(confirmTakeDown(3), /, and the 3 replies under it\?/);
  assert.equal(takenDownNote('abc1234', 1), 'Taken down with its reply (abc1234). The site updates in a minute or two.');
  assert.match(takenDownNote('abc1234', 3), /^Taken down with its 3 replies \(/);
});

test('a reply says what went on the site: it alone, or the comment it let through as well', () => {
  assert.equal(repliedNote(true, 'Jan', 'abc1234', false), 'Your reply to Jan went on as abc1234. It shows on the site in a minute or two.');
  assert.equal(repliedNote(true, 'Jan', 'abc1234', true), 'Jan’s comment and your reply went on as abc1234. They show on the site in a minute or two.');
  assert.equal(repliedNote(false, 'Jan', 'abc1234', false), 'Your reply to Jan is saved on this laptop as abc1234. Publish from the Tags page.');
});

test('a reply that is written but not sent is asked about by name', () => {
  assert.equal(confirmLoseReply('Jan'), 'You’ve started a reply to Jan that isn’t sent. Go on and lose it?');
});

test('a long comment is known by how it starts, cut between words and never through an emoji', () => {
  assert.equal(startOf('Hi  Andy!!!\n\nBye'), 'Hi Andy!!! Bye');
  assert.equal(startOf('one two three four', 12), 'one two…');
  assert.equal(startOf('😭'.repeat(20), 5), `${'😭'.repeat(5)}…`);
});

test('publishing says where it went: the site, or this laptop', () => {
  assert.equal(publishedNote(true, 2, 'abc1234'), 'Published 2 as abc1234. They appear on the site in a minute or two.');
  assert.equal(publishedNote(false, 1, 'abc1234'), 'Saved 1 on this laptop as abc1234. Publish from the Tags page.');
  assert.equal(takenDownNote('abc1234'), 'Taken down (abc1234). The site updates in a minute or two.');
});

test('trusting someone says first what it publishes, and what it means from then on', () => {
  assert.equal(confirmTrust('Jan', 1), 'Trust Jan? This comment is published now. After this, whatever is sent from the same browser goes on the site without waiting for you.');
  assert.match(confirmTrust('Jan', 3), /^Trust Jan\? All 3 of their waiting comments are published now\./);
  assert.equal(trustedNote(true, 'Jan', 1, 'abc1234'), 'You trust Jan now. Published 1 as abc1234. They appear on the site in a minute or two.');
});

test('badging earlier comments warns that a name proves nothing', () => {
  assert.equal(badgeLabel(1), 'Badge 1 earlier comment');
  assert.equal(badgeLabel(6), 'Badge 6 earlier comments');
  assert.match(confirmBadge('Jan', ['1 Dec 2026, Hanoi', '2 Dec 2026, Sa Pa']), /on these 2 comments signed “Jan”\? Anyone could have typed that name, so only do it if you know they are all theirs\.\n\n• 1 Dec 2026, Hanoi\n• 2 Dec 2026, Sa Pa$/);
  assert.match(confirmBadge('Jan', ['1 Dec 2026, Hanoi']), /on this comment .* if you know it is theirs\.\n\n• 1 Dec 2026, Hanoi$/);
  assert.match(confirmBadge('Jan', Array(15).fill('x')), /and 3 more$/);
  assert.equal(badgedNote(true, 6, 'abc1234'), 'Badged 6 as abc1234. They show on the site in a minute or two.');
  assert.equal(badgedNote(false, 1, 'abc1234'), 'Badged 1 on this laptop as abc1234. Publish from the Tags page.');
});

test('only what was sent before they were trusted counts as earlier: a later one came from somewhere else', () => {
  const all = [
    { name: 'Jan', date: '2026-12-20T10:00:00.000Z' }, { name: 'Jan', date: '2026-12-29T10:00:00.000Z' },
    { name: 'jan', date: '2026-12-20T10:00:00.000Z' }, { name: 'Sam', date: '2026-12-20T10:00:00.000Z' },
  ];
  assert.deepEqual(earlierThan({ name: 'Jan', at: '2026-12-28T00:00:00.000Z' }, all), [all[0]]);
  // Trusted, but nobody knows since when: nothing is offered.
  assert.deepEqual(earlierThan({ name: 'Jan', at: '' }, all), []);
});

test('the ids sent are the ones still listed, in list order', () => {
  assert.deepEqual(chosenIds([{ id: 'a' }, { id: 'b' }, { id: 'c' }], new Set(['c', 'a', 'gone'])), ['a', 'c']);
  assert.deepEqual(chosenIds([], new Set(['a'])), []);
});
