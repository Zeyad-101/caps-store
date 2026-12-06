import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextIndex, shouldAutoplay, canPlayVideo, counterText } from '../../assets/hero-core.js';

test('nextIndex wraps forward and back', () => {
  assert.equal(nextIndex(0, 3), 1);
  assert.equal(nextIndex(2, 3), 0);
  assert.equal(nextIndex(0, 3, -1), 2);
  assert.equal(nextIndex(0, 1), 0);
  assert.equal(nextIndex(0, 0), 0);
});
test('autoplay needs two slides, the setting and no reduced motion', () => {
  assert.equal(shouldAutoplay({ slideCount: 2, autoplay: true, reducedMotion: false }), true);
  assert.equal(shouldAutoplay({ slideCount: 1, autoplay: true, reducedMotion: false }), false);
  assert.equal(shouldAutoplay({ slideCount: 3, autoplay: false, reducedMotion: false }), false);
  assert.equal(shouldAutoplay({ slideCount: 3, autoplay: true, reducedMotion: true }), false);
});
test('video is skipped for reduced motion, Save-Data and 2G', () => {
  assert.equal(canPlayVideo({ reducedMotion: false }), true);
  assert.equal(canPlayVideo({ reducedMotion: false, saveData: false, effectiveType: '4g' }), true);
  assert.equal(canPlayVideo({ reducedMotion: false, effectiveType: '3g' }), true);
  assert.equal(canPlayVideo({ reducedMotion: true }), false);
  assert.equal(canPlayVideo({ reducedMotion: false, saveData: true }), false);
  assert.equal(canPlayVideo({ reducedMotion: false, effectiveType: '2g' }), false);
  assert.equal(canPlayVideo({ reducedMotion: false, effectiveType: 'slow-2g' }), false);
});
test('counter', () => {
  assert.equal(counterText(0, 3), '01 / 03');
  assert.equal(counterText(2, 3), '03 / 03');
});
