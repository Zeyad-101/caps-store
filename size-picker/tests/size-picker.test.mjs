import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const picker = read('snippets/variant-picker.liquid');
const css = read('assets/variant-picker.css');

// The declarations of one top-level rule, found by its exact selector.
const rule = (selector) => {
  const start = css.indexOf(`\n${selector} {`);
  assert.notEqual(start, -1, `missing CSS rule: ${selector}`);
  return css.slice(start, css.indexOf('\n}', start));
};

test('the Size option renders as boxes; other options keep swatches and pills', () => {
  assert.match(picker, /variant-picker__group--size/);
  assert.match(picker, /assign value_class = 'box'/);
  assert.match(picker, /assign value_class = 'swatch'/);
  assert.match(picker, /assign value_class = 'pill'/);
});

test('sizes sit in a five-column grid and the chosen one is solid ink', () => {
  assert.match(rule('.variant-picker__group--size .variant-picker__values'), /repeat\(5, minmax\(0, 1fr\)\)/);
  assert.match(rule('.variant-picker__input:checked + .variant-picker__box'), /background-color: var\(--color-ink\)/);
});

test('size boxes keep one height: wide screens make them wider, not taller', () => {
  assert.match(rule('.variant-picker__box'), /min-block-size: 48px/);
  assert.doesNotMatch(rule('.variant-picker__box'), /aspect-ratio/);
});

test('a sold-out size has a diagonal line through its box', () => {
  assert.match(rule('.variant-picker__box.is-unavailable'), /linear-gradient\(\s*to top right/);
});
