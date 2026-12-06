// The featured collection's inline shuffle (snippets/featured-shuffle.liquid), run against a fake list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const snippet = () => readFileSync(new URL('../../snippets/featured-shuffle.liquid', import.meta.url), 'utf8');
const source = () => snippet().match(/<script>([\s\S]*?)<\/script>/)[1];

function fakeList(count, show) {
  const list = {
    dataset: { show: String(show) },
    children: Array.from({ length: count }, (_, id) => ({ id, hidden: id >= show })),
    appendChild(item) {
      this.children.splice(this.children.indexOf(item), 1);
      this.children.push(item);
    },
  };
  return list;
}

function run(list, random = Math.random) {
  const math = Object.create(Math);
  math.random = random;
  vm.runInNewContext(source(), { document: { currentScript: { previousElementSibling: list } }, Math: math });
}

const ids = (list) => list.children.map((item) => item.id);

test('shows exactly data-show items, the ones now first', () => {
  const list = fakeList(14, 6);
  run(list);
  assert.deepEqual(
    list.children.map((item) => item.hidden),
    [...Array(6).fill(false), ...Array(8).fill(true)],
  );
});

test('keeps every item once', () => {
  const list = fakeList(14, 6);
  run(list);
  assert.deepEqual(ids(list).sort((a, b) => a - b), [...Array(14).keys()]);
});

test('orders by Math.random', () => {
  const list = fakeList(14, 6);
  run(list, () => 0);
  assert.notDeepEqual(ids(list), [...Array(14).keys()]);
});

test('hides nothing when there are fewer items than data-show', () => {
  const list = fakeList(2, 6);
  run(list);
  assert.deepEqual(list.children.map((item) => item.hidden), [false, false]);
});

test('ignores a missing list', () => {
  assert.doesNotThrow(() => run(null));
});
