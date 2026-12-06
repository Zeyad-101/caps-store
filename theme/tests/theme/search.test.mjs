import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldQuery, addRecent, nextIndex, suggestUrl } from '../../assets/search-core.js';

test('shouldQuery needs two non-space characters', () => {
  assert.equal(shouldQuery(' f '), false);
  assert.equal(shouldQuery(''), false);
  assert.equal(shouldQuery('fi'), true);
});

test('addRecent puts the newest first and dedupes case-insensitively with the newest casing', () => {
  assert.deepEqual(addRecent(['Socks', 'cap'], 'CAP'), ['CAP', 'Socks']);
});

test('addRecent trims and caps the list', () => {
  const full = ['e', 'd', 'c', 'b', 'a'].map((s) => s + s);
  assert.deepEqual(addRecent(full, '  new  '), ['new', 'ee', 'dd', 'cc', 'bb']);
  assert.equal(addRecent(full, 'zz', 3).length, 3);
});

test('addRecent ignores queries shorter than two characters', () => {
  const list = ['cap'];
  assert.equal(addRecent(list, 'a'), list);
  assert.equal(addRecent(list, '  a '), list);
});

test('addRecent does not mutate its input', () => {
  const list = ['Socks'];
  addRecent(list, 'cap');
  assert.deepEqual(list, ['Socks']);
});

test('nextIndex wraps and handles empty lists', () => {
  assert.equal(nextIndex(-1, 1, 3), 0);
  assert.equal(nextIndex(-1, -1, 3), 2);
  assert.equal(nextIndex(2, 1, 3), 0);
  assert.equal(nextIndex(0, -1, 3), 2);
  assert.equal(nextIndex(0, 1, 0), -1);
});

test('suggestUrl encodes the query and asks for the predictive-search section', () => {
  const url = suggestUrl('/', 'fitted 7 1/4', 6);
  assert.ok(url.startsWith('/search/suggest?'));
  assert.ok(url.includes('q=fitted%207%201%2F4'));
  assert.ok(url.includes('resources[type]=query,product,collection'));
  assert.ok(url.includes('resources[limit]=6'));
  assert.ok(url.includes('resources[limit_scope]=each'));
  assert.ok(url.includes('section_id=predictive-search'));
});
