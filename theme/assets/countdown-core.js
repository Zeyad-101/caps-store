/**
 * Pure helpers for the announcement-bar countdown. No DOM access, safe to import in Node.
 * Dates are entered by the merchant as Cairo wall time ("YYYY-MM-DD HH:MM").
 */

const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Africa/Cairo',
  timeZoneName: 'shortOffset',
});

/**
 * Cairo's UTC offset at a given instant, in minutes (GMT+2 -> 120, GMT+3 -> 180).
 * @param {Date} date
 * @returns {number}
 */
export function cairoOffsetMinutes(date) {
  const zone = formatter.formatToParts(date).find((part) => part.type === 'timeZoneName')?.value ?? '';
  const match = /^GMT(?:([+-])(\d{1,2})(?::(\d{2}))?)?$/.exec(zone);
  if (!match) return 120;
  if (!match[1]) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === '-' ? -minutes : minutes;
}

/**
 * Parses 'YYYY-MM-DD HH:MM' as Cairo wall time.
 * @param {string} text
 * @returns {number} Epoch ms, or NaN for anything that is not a real date and time.
 */
export function parseCairoDateTime(text) {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(String(text ?? '').trim());
  if (!match) return NaN;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wall);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    return NaN;
  }
  // First guess with the offset at the wall time read as UTC, then re-check at the guessed instant.
  const guess = wall - cairoOffsetMinutes(new Date(wall)) * 60000;
  return wall - cairoOffsetMinutes(new Date(guess)) * 60000;
}

/**
 * Splits a duration into whole days, hours, minutes and seconds (clamped at 0).
 * @param {number} ms
 * @returns {{ days: number, hours: number, minutes: number, seconds: number }}
 */
export function remainingParts(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/**
 * Replaces [key] tokens with values.
 * @param {string} template
 * @param {Record<string, string | number>} values
 * @returns {string}
 */
export function fillTemplate(template, values) {
  return template.replace(/\[(\w+)\]/g, (token, key) => (key in values ? String(values[key]) : token));
}
