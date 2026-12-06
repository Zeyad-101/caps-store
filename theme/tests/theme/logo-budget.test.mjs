import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../snippets/logo-symbol.liquid', import.meta.url), 'utf8');
const rootSvg = source.match(/<svg\b[^>]*>/)?.[0] ?? '';

test('logo symbol stays within the 15 KB inline budget', () => {
  assert.ok(Buffer.byteLength(source) <= 15360, `symbol is ${Buffer.byteLength(source)} bytes`);
});

test('logo symbol exposes the contract ids and layers', () => {
  assert.ok(source.includes('id="demo-logo"'));
  assert.ok(source.includes('logo__extrude'));
  assert.ok(source.includes('logo__chrome'));
  assert.ok(source.includes('logo__shine'));
  assert.ok(source.includes('id="demo-logo-clip"'));
});

test('logo symbol has no fixed sizes or inline styles', () => {
  assert.ok(rootSvg.length > 0, 'root <svg> found');
  assert.doesNotMatch(rootSvg, /\b(width|height)=/);
  assert.doesNotMatch(source, /style="/);
});

test('the letterform path exists once and coordinates are rounded to 1 decimal', () => {
  assert.equal(source.match(/<path[^>]*\bd="/g)?.length, 1);
  const d = source.match(/<path[^>]*\bd="([^"]+)"/)[1];
  assert.doesNotMatch(d, /\d\.\d{2,}/);
});
