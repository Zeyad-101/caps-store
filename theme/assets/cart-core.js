/**
 * Pure cart helpers (no DOM, no network) shared by the cart drawer, header badge and discount form.
 * @typedef {{ variant_id: number, quantity: number }} CartLine
 * @typedef {{ code: string, applicable: boolean }} CartDiscountCode
 * @typedef {{ items?: CartLine[], item_count?: number, discount_codes?: CartDiscountCode[] }} Cart
 */

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/**
 * Item count the shopper sees: `item_count` minus the gift-wrap line quantity.
 * @param {Cart} cart
 * @param {number} [giftWrapVariantId]
 * @returns {number}
 */
export function visibleItemCount(cart, giftWrapVariantId) {
  const total = cart.item_count ?? 0;
  if (!giftWrapVariantId) return total;
  let gift = 0;
  for (const item of cart.items ?? []) {
    if (item.variant_id === giftWrapVariantId) gift += item.quantity;
  }
  return total - gift;
}

/**
 * True when the cart holds nothing but the gift wrap line. The drawer shows its empty state then, so the line has to go.
 * @param {Cart} cart
 * @param {number} [giftWrapVariantId]
 * @returns {boolean}
 */
export function strandedGift(cart, giftWrapVariantId) {
  if (!giftWrapVariantId || !(cart.item_count > 0)) return false;
  return visibleItemCount(cart, giftWrapVariantId) === 0;
}

/**
 * Appends `code` (trimmed) unless already present, ignoring case.
 * @param {string[]} codes
 * @param {string} code
 * @returns {string[]}
 */
export function withCode(codes, code) {
  const next = code.trim();
  if (!next || codes.some((c) => same(c, next))) return [...codes];
  return [...codes, next];
}

/**
 * Removes `code` ignoring case.
 * @param {string[]} codes
 * @param {string} code
 * @returns {string[]}
 */
export function withoutCode(codes, code) {
  const target = code.trim();
  return codes.filter((c) => !same(c, target));
}

/**
 * Codes the cart actually applies.
 * @param {Cart} cart
 * @returns {string[]}
 */
export function appliedCodes(cart) {
  return (cart.discount_codes ?? []).filter((d) => d.applicable).map((d) => d.code);
}

/**
 * Whether a submitted code took effect.
 * @param {Cart} cart
 * @param {string} code
 * @returns {'applied' | 'rejected'}
 */
export function codeOutcome(cart, code) {
  const target = code.trim();
  const hit = (cart.discount_codes ?? []).find((d) => same(d.code, target));
  return hit?.applicable ? 'applied' : 'rejected';
}

/**
 * Shopify's description when it sent one, else the drawer's localized generic message (data-error-generic).
 * @param {any} error
 * @param {Element} node An element inside <cart-drawer>.
 * @returns {string}
 */
export function messageOf(error, node) {
  return error?.description || node.closest('cart-drawer')?.dataset.errorGeneric || '';
}

/**
 * Waits for `promise` to settle, but never longer than `ms`. Never rejects.
 * @param {Promise<unknown>} promise
 * @param {number} ms
 * @returns {Promise<void>}
 */
export function settleWithin(promise, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    promise.then(done, done);
  });
}
