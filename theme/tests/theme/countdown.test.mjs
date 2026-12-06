import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cairoOffsetMinutes,
  parseCairoDateTime,
  remainingParts,
  fillTemplate,
} from '../../assets/countdown-core.js';

test('winter offset', () => {
  assert.equal(cairoOffsetMinutes(new Date(Date.UTC(2026, 11, 1))), 120);
});

test('summer offset', () => {
  assert.equal(cairoOffsetMinutes(new Date(Date.UTC(2026, 6, 1))), 180);
});

test('parses winter', () => {
  assert.equal(parseCairoDateTime('2026-12-01 23:59'), Date.UTC(2026, 11, 1, 21, 59));
});

test('parses summer', () => {
  assert.equal(parseCairoDateTime('2026-07-01 12:00'), Date.UTC(2026, 6, 1, 9, 0));
});

test('rejects junk', () => {
  assert.ok(Number.isNaN(parseCairoDateTime('next friday')));
  assert.ok(Number.isNaN(parseCairoDateTime('')));
  assert.ok(Number.isNaN(parseCairoDateTime('2026-13-01 10:00')));
});

test('parts', () => {
  assert.deepEqual(remainingParts(90061000), { days: 1, hours: 1, minutes: 1, seconds: 1 });
  assert.deepEqual(remainingParts(-5), { days: 0, hours: 0, minutes: 0, seconds: 0 });
});

test('template', () => {
  assert.equal(fillTemplate('[days] days [hours] h', { days: 2, hours: 5 }), '2 days 5 h');
});
