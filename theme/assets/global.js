import { createScrollLock } from './scroll-lock-core.js';

/**
 * Returns a debounced version of `fn` that waits `ms` after the last call.
 * @template {(...args: any[]) => void} T
 * @param {T} fn
 * @param {number} ms
 * @returns {(...args: Parameters<T>) => void}
 */
export function debounce(fn, ms) {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), ms);
  };
}

/**
 * Runs `fn` now, or once the non-blocking stylesheets (<link data-defer-css>, media="print" until loaded) are in, so a
 * dialog opened early is not shown unstyled. A failed or stalled sheet stops holding it back (after 5s at most).
 * @param {() => void} fn
 */
export function whenStyled(fn) {
  const pending = [...document.querySelectorAll('link[data-defer-css][media="print"]')];
  if (!pending.length) return void fn();
  const loaded = pending.map(
    (link) =>
      new Promise((resolve) => {
        link.addEventListener('load', resolve, { once: true });
        link.addEventListener('error', resolve, { once: true });
      }),
  );
  Promise.race([Promise.all(loaded), new Promise((resolve) => setTimeout(resolve, 5000))]).then(() => fn());
}

/** Theme-wide event bus. Events: cart:updated, cart:open, wishlist:changed, overlay:change ({ open }). */
export const bus = new EventTarget();

/**
 * Dispatches a CustomEvent on the bus.
 * @param {string} name
 * @param {any} [detail]
 */
export function emit(name, detail) {
  bus.dispatchEvent(new CustomEvent(name, { detail }));
}

/**
 * Subscribes to a bus event.
 * @param {string} name
 * @param {(e: CustomEvent) => void} fn
 * @returns {() => void} Unsubscribe function.
 */
export function on(name, fn) {
  bus.addEventListener(name, fn);
  return () => bus.removeEventListener(name, fn);
}

let lockImpl;
function getLock() {
  lockImpl ??= createScrollLock(document.documentElement);
  return lockImpl;
}

/** Page scroll lock bound to <html data-overlay>. Lazily binds so importing in Node is safe. */
export const scrollLock = {
  lock() {
    getLock().lock();
  },
  unlock() {
    getLock().unlock();
  },
};

/** A stalled request (weak mobile network) must not hold the mutation queue, and with it checkout, forever. */
const CART_TIMEOUT = 15000;

/**
 * POSTs JSON to a Cart Ajax endpoint, asking for the cart-drawer section back.
 * @param {'cart/add.js' | 'cart/change.js' | 'cart/update.js'} endpoint
 * @param {object} body
 * @returns {Promise<any>} Parsed response body.
 * @throws {Error} `message` is Shopify's description when it sent one (also on `error.description`), else the status line.
 * A request still unanswered after CART_TIMEOUT rejects with a `TimeoutError`, which has no description.
 */
async function postCart(endpoint, body) {
  const response = await fetch(window.Shopify.routes.root + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ ...body, sections: 'cart-drawer', sections_url: location.pathname }),
    signal: AbortSignal.timeout(CART_TIMEOUT),
  });
  return readJson(response);
}

/**
 * Parses a Cart Ajax response. Error bodies are not always JSON (proxies, 5xx) and neither is an odd 200, so a
 * body that is not an object is an error carrying the status line.
 * @param {Response} response
 * @returns {Promise<any>}
 */
async function readJson(response) {
  const json = await response.json().catch(() => null);
  if (!response.ok || json === null || typeof json !== 'object') {
    const description = json?.description || json?.message || '';
    const error = new Error(description || `${response.status} ${response.statusText}`.trim());
    error.status = response.status;
    error.description = description;
    throw error;
  }
  return json;
}

/**
 * Cart mutations run one at a time, in call order: a response to an earlier request can never overwrite the
 * result of a later one, so `cart:updated` always carries the newest sections. A failure does not block the queue.
 */
let queue = Promise.resolve();
function enqueue(task) {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

/**
 * Builds { cart, sections } and emits `cart:updated` unless silent.
 * @param {any} cart
 * @param {any} sections
 * @param {boolean} [silent]
 */
function settle(cart, sections, silent) {
  const result = { cart, sections };
  if (!silent) emit('cart:updated', result);
  return result;
}

/** Splits a change/update response body (the cart plus `sections`). */
function settleCart(json, silent) {
  const { sections, ...cart } = json;
  return settle(cart, sections, silent);
}

// Unqueued mutations: only ever called from inside an enqueue() entry (cartApi methods, cartApi.batch).
async function rawAdd(items, { silent = false } = {}) {
  const json = await postCart('cart/add.js', { items });
  // The add itself succeeded; a failed re-read must not make it look like it failed.
  const cart = await rawGet().catch(() => null);
  return settle(cart, json.sections, silent);
}

async function rawChange({ id, quantity }, { silent = false } = {}) {
  return settleCart(await postCart('cart/change.js', { id, quantity }), silent);
}

async function rawUpdate(body, { silent = false } = {}) {
  return settleCart(await postCart('cart/update.js', body), silent);
}

async function rawGet() {
  const response = await fetch(window.Shopify.routes.root + 'cart.js', {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(CART_TIMEOUT),
  });
  return readJson(response);
}

/**
 * Ajax Cart API client. Mutations are serialised and resolve `{ cart, sections }`; unless `silent` they also emit
 * `cart:updated` with it. `silent` is for multi-step flows (variant swap) that render once at the end.
 * `cart` is null when add succeeded but the follow-up cart.js read failed: consumers must tolerate that.
 */
export const cartApi = {
  /**
   * @param {{ id: number, quantity: number, properties?: object }[]} items
   * @param {{ silent?: boolean }} [options] `silent`: do not emit `cart:updated`.
   */
  add(items, options) {
    return enqueue(() => rawAdd(items, options));
  },
  /**
   * @param {{ id: string, quantity: number }} line `id` is the line item key.
   * @param {{ silent?: boolean }} [options] `silent`: do not emit `cart:updated`.
   */
  change(line, options) {
    return enqueue(() => rawChange(line, options));
  },
  /**
   * @param {object} body e.g. { updates, discount, attributes, note }
   * @param {{ silent?: boolean }} [options] `silent`: do not emit `cart:updated` (e.g. saving the order note).
   */
  update(body, options) {
    return enqueue(() => rawUpdate(body, options));
  },
  /**
   * Runs a multi-request flow as ONE queue entry: no other mutation (another line's change, a quick add) can run
   * between its requests, so nothing can emit or render a half-done cart. `fn` gets unqueued `add`, `change`,
   * `update` and `get` with the same signatures as above; pass `{ silent: true }` to the mutations and emit the
   * final state yourself. Resolves with what `fn` returns, rejects with what it throws.
   * @template T
   * @param {(tx: { add: typeof rawAdd, change: typeof rawChange, update: typeof rawUpdate, get: typeof rawGet }) => Promise<T>} fn
   * @returns {Promise<T>}
   */
  batch(fn) {
    return enqueue(() => fn({ add: rawAdd, change: rawChange, update: rawUpdate, get: rawGet }));
  },
  /** Plain cart object; does not emit and is not queued. */
  get() {
    return rawGet();
  },
};

/**
 * Plays a one-off transform/opacity animation, unless the visitor asked for reduced motion.
 * @param {Element|null|undefined} el
 * @param {Keyframe[]} frames
 * @param {KeyframeAnimationOptions} options
 */
export function motion(el, frames, options) {
  if (el?.animate && globalThis.matchMedia && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate(frames, options);
}

/**
 * Writes the cart count into every `[data-cart-count]` badge. Hidden at 0. The badge is aria-hidden, so the
 * `data-label-zero|one|other` template (with "[count]") relabels its enclosing link.
 * @param {number} n
 */
export function setCartCount(n) {
  for (const badge of document.querySelectorAll('[data-cart-count]')) {
    const added = n > (Number(badge.textContent) || 0);
    badge.textContent = n > 0 ? String(n) : '';
    badge.hidden = n <= 0;
    const { labelZero, labelOne, labelOther } = badge.dataset;
    const template = n <= 0 ? labelZero : n === 1 ? labelOne : labelOther;
    if (template) badge.closest('a')?.setAttribute('aria-label', template.replace('[count]', String(n)));
    if (!added) continue;
    // Something was added: the cart icon bounces and the Volt badge pops.
    motion(badge.closest('a')?.querySelector?.('svg'), [{ transform: 'none' }, { transform: 'translateY(-4px) rotate(-8deg)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,1.6,.5,1)' });
    motion(badge, [{ transform: 'scale(.4)' }, { transform: 'scale(1.25)' }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  }
}
