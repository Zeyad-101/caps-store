import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visibleItemCount, strandedGift, withCode, withoutCode, appliedCodes, codeOutcome, settleWithin, messageOf } from '../../assets/cart-core.js';

test('visibleItemCount excludes gift wrap', () => {
  const cart = {
    items: [
      { variant_id: 1, quantity: 2 },
      { variant_id: 9, quantity: 1 },
    ],
    item_count: 3,
  };
  assert.equal(visibleItemCount(cart, 9), 2);
  assert.equal(visibleItemCount(cart), 3);
});

test('withCode dedupes case-insensitively', () => {
  assert.deepEqual(withCode(['WELCOME10'], ' welcome10 '), ['WELCOME10']);
  assert.deepEqual(withCode([], 'A'), ['A']);
});

test('withoutCode removes case-insensitively', () => {
  assert.deepEqual(withoutCode(['A', 'B'], 'a'), ['B']);
});

test('appliedCodes lists only applicable codes', () => {
  const cart = {
    discount_codes: [
      { code: 'A', applicable: true },
      { code: 'B', applicable: false },
    ],
  };
  assert.deepEqual(appliedCodes(cart), ['A']);
});

test('codeOutcome', () => {
  const cart = {
    discount_codes: [
      { code: 'Bad', applicable: false },
      { code: 'Good', applicable: true },
    ],
  };
  assert.equal(codeOutcome(cart, 'bad'), 'rejected');
  assert.equal(codeOutcome(cart, 'missing'), 'rejected');
  assert.equal(codeOutcome(cart, 'GOOD'), 'applied');
});

// ---- cartApi (assets/global.js): fetch and the page globals are stubbed per test ----

const { bus, cartApi, setCartCount } = await import('../../assets/global.js');

const jsonResponse = (body, { ok = true, status = 200, statusText = '' } = {}) => ({
  ok,
  status,
  statusText,
  json: async () => body,
});

function stubPage(fetchImpl) {
  globalThis.window = { Shopify: { routes: { root: '/' } } };
  globalThis.location = { pathname: '/' };
  globalThis.fetch = fetchImpl;
}

function collect() {
  const events = [];
  const handler = (event) => events.push(event.detail);
  bus.addEventListener('cart:updated', handler);
  return { events, stop: () => bus.removeEventListener('cart:updated', handler) };
}

const emptyCart = () => jsonResponse({ items: [], item_count: 0, sections: {} });

test('silent suppresses cart:updated', async () => {
  stubPage(async () => emptyCart());
  const seen = collect();
  await cartApi.change({ id: 'k', quantity: 0 }, { silent: true });
  assert.equal(seen.events.length, 0);
  await cartApi.add([{ id: 1, quantity: 1 }], { silent: true });
  assert.equal(seen.events.length, 0);
  await cartApi.change({ id: 'k', quantity: 0 });
  assert.equal(seen.events.length, 1);
  seen.stop();
});

test('a silent call still resolves { cart, sections }', async () => {
  stubPage(async () => jsonResponse({ items: [], item_count: 0, sections: { 'cart-drawer': '<p>x</p>' } }));
  const result = await cartApi.change({ id: 'k', quantity: 0 }, { silent: true });
  assert.deepEqual(result.sections, { 'cart-drawer': '<p>x</p>' });
  assert.equal(result.cart.item_count, 0);
});

test('a non-OK JSON error rejects with the description', async () => {
  stubPage(async () => jsonResponse({ status: 422, message: 'Cart Error', description: 'All 2 are in your cart.' }, { ok: false, status: 422 }));
  const seen = collect();
  await assert.rejects(cartApi.add([{ id: 1, quantity: 3 }]), { message: 'All 2 are in your cart.' });
  assert.equal(seen.events.length, 0);
  seen.stop();
});

test('a non-JSON 5xx rejects with a message and does not crash', async () => {
  stubPage(async () => ({
    ok: false,
    status: 502,
    statusText: 'Bad Gateway',
    json: async () => {
      throw new SyntaxError('Unexpected token <');
    },
  }));
  await assert.rejects(cartApi.change({ id: 'k', quantity: 1 }), (error) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /502/);
    return true;
  });
});

test('an OK response with a non-JSON body rejects cleanly instead of throwing a TypeError', async () => {
  stubPage(async () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => {
      throw new SyntaxError('Unexpected token <');
    },
  }));
  await assert.rejects(cartApi.change({ id: 'k', quantity: 1 }), (error) => {
    assert.ok(!(error instanceof TypeError));
    assert.ok(error instanceof Error);
    return true;
  });
});

test('add still resolves and emits when the follow-up cart.js fails', async () => {
  stubPage(async (url) => {
    if (String(url).endsWith('cart.js')) throw new Error('offline');
    return jsonResponse({ items: [], sections: { 'cart-drawer': '<p>a</p>' } });
  });
  const seen = collect();
  const result = await cartApi.add([{ id: 1, quantity: 1 }]);
  assert.equal(result.cart, null);
  assert.deepEqual(result.sections, { 'cart-drawer': '<p>a</p>' });
  assert.equal(seen.events.length, 1);
  assert.equal(seen.events[0].cart, null);
  seen.stop();
});

test('mutations are serialised: emits follow call order even when the first response is slower', async () => {
  const started = [];
  stubPage(
    (url, init) =>
      new Promise((resolve) => {
        const { id } = JSON.parse(init.body);
        started.push(id);
        // The first call answers later than the second would have.
        setTimeout(() => resolve(jsonResponse({ items: [], item_count: 0, sections: { tag: id } })), id === 'first' ? 40 : 0);
      }),
  );
  const seen = collect();
  const first = cartApi.change({ id: 'first', quantity: 1 });
  const second = cartApi.change({ id: 'second', quantity: 2 });
  await Promise.all([first, second]);
  assert.deepEqual(started, ['first', 'second']);
  assert.deepEqual(
    seen.events.map((detail) => detail.sections.tag),
    ['first', 'second'],
  );
  seen.stop();
});

test('a failed mutation does not block the ones queued after it', async () => {
  let call = 0;
  stubPage(async () => (++call === 1 ? jsonResponse({ description: 'nope' }, { ok: false, status: 422 }) : emptyCart()));
  const failed = cartApi.change({ id: 'a', quantity: 1 });
  const fine = cartApi.change({ id: 'b', quantity: 1 });
  await assert.rejects(failed, { message: 'nope' });
  assert.equal((await fine).cart.item_count, 0);
});

test('setCartCount writes the badge and the zero/one/other link labels', () => {
  const attrs = {};
  const link = { setAttribute: (name, value) => (attrs[name] = value) };
  const badge = {
    textContent: '',
    hidden: false,
    dataset: { labelZero: 'Cart, empty', labelOne: 'Cart, [count] item', labelOther: 'Cart, [count] items' },
    closest: () => link,
  };
  globalThis.document = { querySelectorAll: () => [badge] };

  setCartCount(0);
  assert.equal(badge.hidden, true);
  assert.equal(badge.textContent, '');
  assert.equal(attrs['aria-label'], 'Cart, empty');

  setCartCount(1);
  assert.equal(badge.hidden, false);
  assert.equal(badge.textContent, '1');
  assert.equal(attrs['aria-label'], 'Cart, 1 item');

  setCartCount(4);
  assert.equal(badge.textContent, '4');
  assert.equal(attrs['aria-label'], 'Cart, 4 items');
});

test('batch is atomic: a concurrent change cannot slot between the swap requests or emit mid-swap', async () => {
  const requests = [];
  stubPage(async (url, init) => {
    const path = String(url).split('/').pop();
    const body = init?.body ? JSON.parse(init.body) : {};
    requests.push(`${path}:${body.id ?? body.items?.[0]?.id ?? ''}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return jsonResponse({ items: [], item_count: 0, sections: { tag: requests.length } });
  });
  const seen = collect();
  const { emit } = await import('../../assets/global.js');

  const swap = cartApi.batch(async (cart) => {
    await cart.add([{ id: 7, quantity: 2 }], { silent: true });
    const result = await cart.change({ id: 'old', quantity: 0 }, { silent: true });
    emit('cart:updated', result);
    return result;
  });
  // A debounced change from another line fires while the swap is between its requests.
  await new Promise((resolve) => setTimeout(resolve, 8));
  const other = cartApi.change({ id: 'other', quantity: 3 });
  await Promise.all([swap, other]);

  assert.deepEqual(requests, ['add.js:7', 'cart.js:', 'change.js:old', 'change.js:other']);
  assert.equal(seen.events.length, 2, 'one render for the swap, one for the other change, in that order');
  assert.ok(seen.events[0].sections.tag < seen.events[1].sections.tag);
  seen.stop();
});

test('batch rejects with what the flow throws and does not block the queue', async () => {
  stubPage(async () => emptyCart());
  await assert.rejects(
    cartApi.batch(async () => {
      throw new Error('boom');
    }),
    { message: 'boom' },
  );
  assert.equal((await cartApi.change({ id: 'k', quantity: 1 })).cart.item_count, 0);
});

test('strandedGift is true only for a cart holding nothing but the gift wrap line', () => {
  const gift = { variant_id: 9, quantity: 1 };
  assert.equal(strandedGift({ item_count: 1, items: [gift] }, 9), true);
  assert.equal(strandedGift({ item_count: 3, items: [{ variant_id: 1, quantity: 2 }, gift] }, 9), false);
  assert.equal(strandedGift({ item_count: 0, items: [] }, 9), false);
  assert.equal(strandedGift({ item_count: 2, items: [{ variant_id: 1, quantity: 2 }] }, 9), false);
  assert.equal(strandedGift({ item_count: 1, items: [gift] }, undefined), false);
});

// A stalled network: fetch only settles when its signal aborts, as the real one does.
const stalledFetch = (url, init) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal.reason)));

// Runs AbortSignal.timeout on a 5ms clock and records the durations asked for.
function fastTimeouts(t) {
  const asked = [];
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    asked.push(ms);
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('timed out', 'TimeoutError')), 5);
    return controller.signal;
  });
  return asked;
}

test('a hung mutation times out, rejects without a description and does not stall the queue', { timeout: 2000 }, async (t) => {
  const asked = fastTimeouts(t);
  let call = 0;
  stubPage((url, init) => (++call === 1 ? stalledFetch(url, init) : Promise.resolve(emptyCart())));
  const hung = cartApi.change({ id: 'a', quantity: 1 });
  const next = cartApi.change({ id: 'b', quantity: 1 });
  // No `description`, so the drawer shows its localized generic error.
  await assert.rejects(hung, (error) => error.name === 'TimeoutError' && !error.description);
  assert.equal((await next).cart.item_count, 0);
  assert.deepEqual(asked, [15000, 15000]);
});

test('a hung cart.js read times out too', { timeout: 2000 }, async (t) => {
  const asked = fastTimeouts(t);
  stubPage(stalledFetch);
  await assert.rejects(cartApi.get(), { name: 'TimeoutError' });
  assert.deepEqual(asked, [15000]);
});

test('settleWithin gives up on a promise that never settles', { timeout: 2000 }, async () => {
  const started = Date.now();
  await settleWithin(new Promise(() => {}), 20);
  assert.ok(Date.now() - started >= 15);
});

test('settleWithin resolves as soon as the promise settles, even by rejecting', { timeout: 2000 }, async () => {
  await settleWithin(Promise.resolve(), 60000);
  await settleWithin(Promise.reject(new Error('nope')), 60000);
});

test('messageOf prefers the description, else the drawer generic message', () => {
  const node = { closest: () => ({ dataset: { errorGeneric: 'generic' } }) };
  assert.equal(messageOf({ description: 'All 2 are in your cart.' }, node), 'All 2 are in your cart.');
  assert.equal(messageOf(new DOMException('timed out', 'TimeoutError'), node), 'generic');
  assert.equal(messageOf({}, { closest: () => null }), '');
});
