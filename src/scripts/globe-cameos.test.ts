import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupsOf, type CameoPhoto } from './globe-cameos.ts';

const post = (over: Partial<CameoPhoto>): CameoPhoto => ({
  lat: 21.03, lng: 105.85, caption: '', when: '', place: 'Hanoi', media: [{ src: '/a.jpg', thumb: '/a.webp' }], ...over,
});
const long = 'A story with a great deal to say for itself. '.repeat(6);
const album = post({ lat: 21.0358, lng: 105.8554, place: 'Old Quarter', caption: long, media: ['/1', '/2', '/3', '/4'].map((src) => ({ src })) });
const video = post({ place: 'Train Street', media: [{ src: '/v.mp4', thumb: '/v.webp', clip: '/v-clip.mp4', video: true }] });

test('left to itself, the picture with the most to say leads its place, and the card goes through them all', () => {
  const [g, ...others] = groupsOf([album, video]);
  assert.equal(others.length, 0);
  assert.equal(g.best, album);
  assert.equal(g.pinned, false);
  assert.deepEqual(g.pics, ['/1', '/2', '/3', '/4', '/v.webp']);
});

test('a picture chosen for the globe is its place’s card, however much the others say', () => {
  const chosen = { ...video, pin: true };
  const [g] = groupsOf([album, chosen, post({ icon: '🤥', caption: long })]);
  assert.equal(g.best, chosen);
  assert.equal(g.title, 'Train Street');
  assert.equal(g.pinned, true);
  assert.deepEqual(g.pics, ['/v.webp']); // the card stays on it; the rest are a press away
  assert.equal(g.posts.length, 3);
});

test('a chosen picture’s card comes before any other place’s', () => {
  const far = post({ lat: 5.8, lng: 118.1, place: 'Sandakan', caption: long, icon: '🐋', media: ['/5', '/6', '/7', '/8'].map((src) => ({ src })) });
  const byScore = groupsOf([far, album, { ...video, pin: true }]).sort((a, b) => b.score - a.score);
  assert.deepEqual(byScore.map((g) => g.title), ['Train Street', 'Sandakan']);
});
