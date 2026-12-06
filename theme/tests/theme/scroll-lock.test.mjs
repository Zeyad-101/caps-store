import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScrollLock } from '../../assets/scroll-lock-core.js';

function fakeEl() {
  const calls = [];
  return {
    calls,
    setAttribute: (...args) => calls.push(['set', ...args]),
    removeAttribute: (...args) => calls.push(['remove', ...args]),
  };
}

test('lock sets data-overlay once', () => {
  const el = fakeEl();
  const lock = createScrollLock(el);
  lock.lock();
  lock.lock();
  assert.deepEqual(el.calls, [['set', 'data-overlay', '']]);
  assert.equal(lock.depth, 2);
});

test('unlock removes only at zero', () => {
  const el = fakeEl();
  const lock = createScrollLock(el);
  lock.lock();
  lock.lock();
  lock.unlock();
  assert.deepEqual(el.calls, [['set', 'data-overlay', '']]);
  assert.equal(lock.depth, 1);
  lock.unlock();
  assert.deepEqual(el.calls, [['set', 'data-overlay', ''], ['remove', 'data-overlay']]);
  assert.equal(lock.depth, 0);
});

test('unlock below zero is a no-op', () => {
  const el = fakeEl();
  const lock = createScrollLock(el);
  lock.unlock();
  assert.deepEqual(el.calls, []);
  assert.equal(lock.depth, 0);
});
