import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWishlist } from '../../assets/wishlist-core.js';

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
  };
}

test('starts empty on corrupt json', () => {
  const wishlist = createWishlist(fakeStorage({ 'demo:wishlist': '{oops' }));
  assert.deepEqual(wishlist.list(), []);
});

test('toggle adds then removes', () => {
  const wishlist = createWishlist(fakeStorage());
  assert.equal(wishlist.toggle('a'), true);
  assert.equal(wishlist.has('a'), true);
  assert.equal(wishlist.toggle('a'), false);
  assert.equal(wishlist.count(), 0);
});

test('persists', () => {
  const storage = fakeStorage();
  createWishlist(storage).toggle('a');
  assert.deepEqual(JSON.parse(storage.getItem('demo:wishlist')), ['a']);
});

test('caps at max dropping oldest', () => {
  const wishlist = createWishlist(fakeStorage(), { max: 2 });
  for (const handle of ['a', 'b', 'c']) wishlist.toggle(handle);
  assert.deepEqual(wishlist.list(), ['b', 'c']);
});

test('non-array json and duplicates are sanitised', () => {
  assert.deepEqual(createWishlist(fakeStorage({ 'demo:wishlist': '{"a":1}' })).list(), []);
  assert.deepEqual(createWishlist(fakeStorage({ 'demo:wishlist': '["a","a",3,"b"]' })).list(), ['a', 'b']);
});

test('survives storage that throws', () => {
  const broken = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('denied');
    },
  };
  const wishlist = createWishlist(broken);
  assert.deepEqual(wishlist.list(), []);
  assert.equal(wishlist.toggle('a'), true);
  assert.equal(wishlist.has('a'), true);
  assert.equal(wishlist.count(), 1);
  assert.equal(wishlist.toggle('a'), false);
  assert.equal(wishlist.count(), 0);
});

test('keeps state in memory when only setItem throws', () => {
  const readOnly = {
    getItem: () => null,
    setItem() {
      throw new Error('quota');
    },
  };
  const wishlist = createWishlist(readOnly);
  assert.equal(wishlist.toggle('a'), true);
  assert.equal(wishlist.has('a'), true);
  assert.equal(wishlist.count(), 1);
  assert.deepEqual(wishlist.list(), ['a']);
  assert.equal(wishlist.toggle('a'), false);
  assert.equal(wishlist.count(), 0);
});
