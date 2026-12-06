/**
 * Predictive search helpers. No DOM access, so Node tests can import it.
 */

const MIN_LENGTH = 2;

/**
 * @param {string} q
 * @returns {boolean} Whether the query is long enough to hit the suggest endpoint.
 */
export function shouldQuery(q) {
  return q.trim().length >= MIN_LENGTH;
}

/**
 * Adds a query to the recent searches: newest first, case-insensitive dedupe keeping the newest casing.
 * Returns the same array when the query is too short; never mutates the input.
 * @param {string[]} list
 * @param {string} q
 * @param {number} [max]
 * @returns {string[]}
 */
export function addRecent(list, q, max = 5) {
  const term = q.trim();
  if (term.length < MIN_LENGTH) return list;
  const key = term.toLowerCase();
  return [term, ...list.filter((item) => item.toLowerCase() !== key)].slice(0, max);
}

/**
 * Moves the active option index with wrap-around.
 * @param {number} current Current index, -1 when nothing is active.
 * @param {1 | -1} delta
 * @param {number} length Number of options.
 * @returns {number} New index, -1 when there are no options.
 */
export function nextIndex(current, delta, length) {
  if (length === 0) return -1;
  if (current < 0) return delta > 0 ? 0 : length - 1;
  return (current + delta + length) % length;
}

/**
 * @param {string} root Locale root url, e.g. routes.root_url ('/' or '/en/').
 * @param {string} q
 * @param {number} limit
 * @returns {string}
 */
export function suggestUrl(root, q, limit) {
  return `${root}search/suggest?q=${encodeURIComponent(q)}&resources[type]=query,product,collection&resources[limit]=${limit}&resources[limit_scope]=each&section_id=predictive-search`;
}
