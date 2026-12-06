import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrapIndex, canPreview, findVariant, swipeDirection, middleIndex } from '../../assets/ugc-core.js';

test('wrapIndex', () => {
  assert.equal(wrapIndex(5, 5), 0);
  assert.equal(wrapIndex(-1, 5), 4);
  assert.equal(wrapIndex(2, 0), 0);
});
test('canPreview', () => {
  assert.equal(canPreview({ reducedMotion: false, hover: true }), true);
  assert.equal(canPreview({ reducedMotion: true, hover: true }), false);
  assert.equal(canPreview({ reducedMotion: false, hover: false }), false);
  assert.equal(canPreview({ reducedMotion: false, hover: true, saveData: true }), false);
});
test('findVariant', () => {
  const v = [
    { id: 1, options: ['Black', '7'], available: true },
    { id: 2, options: ['Black', '7 1/4'], available: false },
  ];
  assert.equal(findVariant(v, ['Black', '7 1/4']).id, 2);
  assert.equal(findVariant(v, ['Black', null]), null);
  assert.equal(findVariant(v, ['Red', '7']), null);
});
test('swipeDirection', () => {
  assert.equal(swipeDirection(-60), 1);
  assert.equal(swipeDirection(60), -1);
  assert.equal(swipeDirection(20), 0);
});

test('middleIndex: the customer-video slider starts on the middle card', () => {
  assert.equal(middleIndex(5), 2);
  assert.equal(middleIndex(4), 1);
  assert.equal(middleIndex(3), 1);
  assert.equal(middleIndex(2), 0);
  assert.equal(middleIndex(1), 0);
  assert.equal(middleIndex(0), 0);
});
