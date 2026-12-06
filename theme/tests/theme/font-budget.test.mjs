// The heading font is preloaded on every page, so it ships as the one style the theme uses
// (Archivo 900, width 125%), not the full variable file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';

const assets = new URL('../../assets/', import.meta.url);
const font = new URL('archivo-900-125.woff2', assets);

test('the heading font stays within 40 KB', () => {
  assert.ok(existsSync(font), 'assets/archivo-900-125.woff2 is missing');
  assert.ok(statSync(font).size <= 40 * 1024, `${statSync(font).size} bytes`);
});

// The single face renders every request as 900 / 125%, so a rule asking for anything else would be silently wrong.
test('every heading-font rule asks for weight 900 and width 125%', () => {
  let rules = 0;
  for (const name of readdirSync(assets).filter((n) => n.endsWith('.css'))) {
    const css = readFileSync(new URL(name, assets), 'utf8');
    for (const [, body] of css.matchAll(/\{([^{}]*font-family:\s*var\(--font-heading\)[^{}]*)/g)) {
      rules += 1;
      assert.match(body, /font-weight:\s*900\b/, `${name}: ${body.trim()}`);
      assert.match(body, /font-stretch:\s*125%/, `${name}: ${body.trim()}`);
    }
  }
  assert.ok(rules > 0, 'no heading-font rule found');
});
