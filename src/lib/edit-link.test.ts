import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EDITOR_MARK, editEntry, editPicture, editTrip, editorMark, hasEditorMark } from './edit-link.ts';

test('the mark lasts as long as it is told to, for the whole site, over https only', () => {
  assert.equal(editorMark(3600), 'cw_editor=1; Path=/; Max-Age=3600; Secure; SameSite=Lax');
  assert.equal(editorMark(86_399.9), 'cw_editor=1; Path=/; Max-Age=86399; Secure; SameSite=Lax');
});

test('no time left takes the mark away rather than setting it', () => {
  assert.equal(editorMark(0), 'cw_editor=; Path=/; Max-Age=0; Secure; SameSite=Lax');
  assert.equal(editorMark(-5), 'cw_editor=; Path=/; Max-Age=0; Secure; SameSite=Lax');
});

test('the mark is never HttpOnly — the page has to be able to read it', () => {
  assert.equal(/httponly/i.test(editorMark(60)), false);
});

test('a browser carrying the mark is recognised, wherever it sits among the cookies', () => {
  assert.equal(hasEditorMark(EDITOR_MARK), true);
  assert.equal(hasEditorMark(`theme=dark; ${EDITOR_MARK}`), true);
  assert.equal(hasEditorMark(`${EDITOR_MARK}; theme=dark`), true);
  assert.equal(hasEditorMark(`a=1;${EDITOR_MARK};b=2`), true);
});

test('nothing else counts as the mark', () => {
  assert.equal(hasEditorMark(''), false);
  assert.equal(hasEditorMark('cw_editor='), false);
  assert.equal(hasEditorMark('cw_editor=0'), false);
  assert.equal(hasEditorMark('cw_editor=11'), false);
  assert.equal(hasEditorMark('not_cw_editor=1'), false);
  assert.equal(hasEditorMark('x=cw_editor=1'), false);
});

test('each kind of page opens its own editor', () => {
  assert.deepEqual(editEntry('japan-2022', 'all-food-122822'), { to: 'entry/japan-2022/all-food-122822', label: 'Edit this entry' });
  assert.deepEqual(editTrip('japan-2022'), { to: 'trips/japan-2022', label: 'Edit this trip' });
  assert.deepEqual(editPicture('a-heron'), { to: 'pictures/a-heron', label: 'Edit this picture' });
});

test('no target starts with a slash or names /admin, so the static page holds no admin address', () => {
  for (const t of [editEntry('a', 'b'), editTrip('a'), editPicture('a')]) {
    assert.equal(t.to.startsWith('/'), false);
    assert.equal(t.to.includes('admin'), false);
  }
});
