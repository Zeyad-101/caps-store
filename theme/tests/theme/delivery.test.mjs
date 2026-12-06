// Delivery estimate (assets/delivery-core.js): N working days after the order day, Friday off, Cairo time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addWorkingDays, cairoParts, deliveryDates, formatRange } from '../../assets/delivery-core.js';

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// Saturday 5 Dec 2026 … Friday 11 Dec 2026.
const at = (day, hour = 15, minute = 0) => ({ year: 2026, month: 12, day, hour, minute });
const dayName = (d) => WEEKDAY[d.getUTCDay()];
const policy = { cutoff: 0, min: 2, max: 2, skipFriday: true }; // templates/product.json

test('the reference week starts on a Saturday', () => {
  assert.equal(dayName(new Date(Date.UTC(2026, 11, 5, 12))), 'Saturday');
  assert.equal(dayName(new Date(Date.UTC(2026, 11, 11, 12))), 'Friday');
});

// Every order day, 2 working days, Friday never counted.
for (const [day, ordered, expected] of [
  [5, 'Saturday', 'Monday'],
  [6, 'Sunday', 'Tuesday'],
  [7, 'Monday', 'Wednesday'],
  [8, 'Tuesday', 'Thursday'],
  [9, 'Wednesday', 'Saturday'], // Thursday (1), Friday off, Saturday (2)
  [10, 'Thursday', 'Sunday'], // Friday off, Saturday (1), Sunday (2)
  [11, 'Friday', 'Sunday'], // Saturday (1), Sunday (2)
]) {
  test(`order ${ordered} 3 pm → ${expected}, one day (no range)`, () => {
    const est = deliveryDates(at(day), policy);
    assert.equal(dayName(new Date(Date.UTC(2026, 11, day, 12))), ordered);
    assert.equal(dayName(est.from), expected);
    assert.equal(dayName(est.to), expected);
    assert.equal(est.from.getTime(), est.to.getTime());
    assert.equal(est.beforeCutoff, false);
  });
}

test('the brief example: Wednesday 3 pm shows "Saturday 12 Dec", not a range', () => {
  assert.equal(formatRange(deliveryDates(at(9, 15), policy)), 'Saturday 12 Dec');
});

test('a Friday is never a delivery day, whatever the order day', () => {
  for (let day = 5; day <= 11; day++) {
    for (const n of [1, 2, 3, 4, 5]) {
      const est = deliveryDates(at(day), { ...policy, min: n, max: n });
      assert.notEqual(dayName(est.to), 'Friday', `order ${day} Dec, ${n} days`);
    }
  }
});

test('cut-off: before it the order counts from today and the minutes left are given', () => {
  const est = deliveryDates(at(9, 13, 40), { ...policy, cutoff: 14 });
  assert.equal(est.beforeCutoff, true);
  assert.equal(est.minutesLeft, 20);
  assert.equal(dayName(est.to), 'Saturday');
});

test('cut-off: Wednesday after it counts from Thursday → Sunday', () => {
  const est = deliveryDates(at(9, 15), { ...policy, cutoff: 14 });
  assert.equal(est.beforeCutoff, false);
  assert.equal(dayName(est.to), 'Sunday');
});

test('cut-off: Thursday after it rolls into the Friday off → Sunday (Saturday 1, Sunday 2)', () => {
  assert.equal(dayName(deliveryDates(at(10, 15), { ...policy, cutoff: 14 }).to), 'Sunday');
  assert.equal(dayName(deliveryDates(at(10, 10), { ...policy, cutoff: 14 }).to), 'Sunday');
});

test('cut-off: exactly on the hour counts as after it', () => {
  assert.equal(deliveryDates(at(7, 14, 0), { ...policy, cutoff: 14 }).beforeCutoff, false);
});

test('no cut-off (0): late evening still counts from today', () => {
  assert.equal(dayName(deliveryDates(at(7, 23, 59), policy).to), 'Wednesday');
});

test('per-product days (metafields) change the count; a range shows both days', () => {
  assert.equal(dayName(deliveryDates(at(9), { ...policy, min: 3, max: 3 }).to), 'Sunday');
  const range = deliveryDates(at(9), { ...policy, min: 1, max: 2 });
  assert.equal(formatRange(range), 'Thursday 10 Dec – Saturday 12 Dec');
});

test('slowest below fastest is treated as the fastest; zero or junk means 1 day', () => {
  const est = deliveryDates(at(7), { ...policy, min: 3, max: 1 });
  assert.equal(est.from.getTime(), est.to.getTime());
  assert.equal(dayName(deliveryDates(at(7), { ...policy, min: 0, max: 0 }).to), 'Tuesday');
});

test('Fridays count when "Skip Fridays" is off', () => {
  assert.equal(dayName(deliveryDates(at(9), { ...policy, skipFriday: false }).to), 'Friday');
});

test('addWorkingDays crosses months and years', () => {
  const nye = addWorkingDays(new Date(Date.UTC(2026, 11, 31, 12)), 2, true); // Thursday 31 Dec
  assert.equal(nye.toISOString().slice(0, 10), '2027-01-03'); // Fri 1 Jan off → Sat 2, Sun 3
});

test('cairoParts reads Cairo wall time, including summer time (UTC+3)', () => {
  assert.deepEqual(cairoParts(new Date('2026-12-09T13:00:00Z')), { year: 2026, month: 12, day: 9, hour: 15, minute: 0 });
  assert.deepEqual(cairoParts(new Date('2026-07-01T21:30:00Z')), { year: 2026, month: 7, day: 2, hour: 0, minute: 30 });
});
