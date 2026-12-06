import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeIndex } from '../../assets/feature-strip-core.js';

test('nearest start wins', () => {
  assert.equal(activeIndex(0, [0, 300, 600, 900], 900), 0);
  assert.equal(activeIndex(140, [0, 300, 600, 900], 900), 0);
  assert.equal(activeIndex(160, [0, 300, 600, 900], 900), 1);
  assert.equal(activeIndex(610, [0, 300, 600, 900], 900), 2);
});
test('end of track selects the last item', () => {
  assert.equal(activeIndex(899.5, [0, 300, 600, 900], 900), 3);
  assert.equal(activeIndex(820, [0, 300, 600, 1000], 820), 3);
});
test('single item', () => {
  assert.equal(activeIndex(0, [0], 0), 0);
});
