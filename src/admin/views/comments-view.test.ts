import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chosenIds, confirmDelete, labelFor, publishedNote, takenDownNote } from './comments-view.ts';

test('the buttons say how many are ticked, and nothing when none are', () => {
  assert.equal(labelFor('Publish', 0), 'Publish selected');
  assert.equal(labelFor('Delete', 2), 'Delete selected (2)');
});

test('deleting asks about one comment or several', () => {
  assert.equal(confirmDelete(1), 'Delete 1 comment for good? They are not kept anywhere.');
  assert.equal(confirmDelete(3), 'Delete 3 comments for good? They are not kept anywhere.');
});

test('publishing says where it went: the site, or this laptop', () => {
  assert.equal(publishedNote(true, 2, 'abc1234'), 'Published 2 as abc1234. They appear on the site in a minute or two.');
  assert.equal(publishedNote(false, 1, 'abc1234'), 'Saved 1 on this laptop as abc1234. Publish from the Tags page.');
  assert.equal(takenDownNote('abc1234'), 'Taken down (abc1234). The site updates in a minute or two.');
});

test('the ids sent are the ones still listed, in list order', () => {
  assert.deepEqual(chosenIds([{ id: 'a' }, { id: 'b' }, { id: 'c' }], new Set(['c', 'a', 'gone'])), ['a', 'c']);
  assert.deepEqual(chosenIds([], new Set(['a'])), []);
});
