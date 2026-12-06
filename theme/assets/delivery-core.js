/**
 * Delivery estimate maths (product page). Pure: no DOM, safe to import in Node tests.
 *
 * Rule (client policy 2026-12-03): delivery = N working days after the order day, Friday is a day off and never
 * counted. Example with 2 working days: order Wednesday → Thursday (day 1), Friday skipped, Saturday (day 2).
 * Optional cut-off hour (Cairo time): an order at or after it counts from the next day. 0 means no cut-off.
 * All dates are calendar days on Cairo's calendar, held as UTC-noon Date objects so DST never shifts the day.
 */

/** Cairo's calendar date, hour and minute right now (or at `date`). */
export function cairoParts(date = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .filter((x) => x.type != 'literal')
      .map((x) => [x.type, +x.value]),
  );
  return { year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute };
}

const FRIDAY = 5;

/** `d` plus `n` working days (each step lands on a day that is not a skipped Friday). */
export function addWorkingDays(d, n, skipFriday = true) {
  const x = new Date(d);
  let left = Math.max(0, Math.floor(n));
  while (left > 0) {
    x.setUTCDate(x.getUTCDate() + 1);
    if (!(skipFriday && x.getUTCDay() == FRIDAY)) left--;
  }
  return x;
}

/**
 * @param {{ year: number, month: number, day: number, hour: number, minute?: number }} now Cairo wall time
 * @param {{ cutoff?: number, min: number, max: number, skipFriday?: boolean }} rule
 * @returns {{ from: Date, to: Date, beforeCutoff: boolean, minutesLeft: number }}
 */
export function deliveryDates(now, { cutoff = 0, min, max, skipFriday = true }) {
  const today = new Date(Date.UTC(now.year, now.month - 1, now.day, 12));
  const hasCutoff = Number(cutoff) > 0;
  const beforeCutoff = hasCutoff && now.hour < cutoff;
  const orderDay = hasCutoff && !beforeCutoff ? new Date(today.getTime() + 86_400_000) : today;
  const lo = Math.max(1, Number(min) || 1);
  const hi = Math.max(lo, Number(max) || lo);
  return {
    from: addWorkingDays(orderDay, lo, skipFriday),
    to: addWorkingDays(orderDay, hi, skipFriday),
    beforeCutoff,
    minutesLeft: beforeCutoff ? cutoff * 60 - (now.hour * 60 + (now.minute || 0)) : 0,
  };
}

const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' });

/** "Saturday 6 Dec", or "Thursday 4 Dec – Saturday 6 Dec" when the two days differ. */
export function formatRange({ from, to }) {
  const a = fmt.format(from);
  const b = fmt.format(to);
  return a == b ? a : `${a} – ${b}`;
}
