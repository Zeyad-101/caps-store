import { cartApi, emit, on } from '@theme/global';
import { appliedCodes, codeOutcome, messageOf, withCode, withoutCode } from '@theme/cart-core';

/*
 * The cart drawer's secondary controls (snippets/cart-extras.liquid, snippets/cart-look.liquid), imported by
 * component-cart.js on the first drawer open. What the shopper did before then is picked up on upgrade here (note,
 * gift wrap) or replayed by <cart-drawer> (Apply, remove code).
 */

/** Complete the look markup per product id (a promise), so a render never refetches it. */
const looks = new Map();

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Shows (or clears, with '') the inline error of a drawer block and aria-invalid on its field. */
function showFieldError(root, message) {
  const slot = root.querySelector('[data-extra-error]');
  if (!slot) return;
  slot.hidden = !message;
  slot.querySelector('[data-extra-error-text]').textContent = message;
  if (message) slot.scrollIntoView({ block: 'nearest' }); // the sticky footer must not cover it
  const field = root.querySelector('input[type="text"], textarea');
  if (message) field?.setAttribute('aria-invalid', 'true');
  else field?.removeAttribute('aria-invalid');
}

/**
 * <cart-discount>: Apply is one queue entry (read cart, update with the codes plus the new one, codeOutcome). A rejected
 * code is undone by sending the previous codes again and the field shows the error. Remove x sends the codes without it.
 */
class CartDiscount extends HTMLElement {
  #busy = false;

  constructor() {
    super();
    this.addEventListener('submit', (event) => {
      event.preventDefault();
      this.#apply();
    });
    this.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest('[data-discount-remove]') : null;
      if (button) this.#remove(button);
    });
    this.addEventListener('input', () => showFieldError(this, ''));
  }

  async #apply() {
    const input = this.querySelector('[data-discount-input]');
    const code = input.value.trim();
    if (!code || this.#busy) return;
    this.#busy = true;
    this.querySelector('[type="submit"]').setAttribute('aria-busy', 'true');
    showFieldError(this, '');
    try {
      const outcome = await cartApi.batch(async (cart) => {
        const before = appliedCodes(await cart.get());
        const next = withCode(before, code);
        if (next.length === before.length) return 'applied'; // already on the cart: nothing to send
        const result = await cart.update({ discount: next.join(',') }, { silent: true });
        if (codeOutcome(result.cart, code) === 'applied') {
          emit('cart:updated', result);
          return 'applied';
        }
        await cart.update({ discount: before.join(',') }); // drops the rejected code again and renders
        return 'rejected';
      });
      if (outcome === 'applied') input.value = '';
      else showFieldError(this, this.dataset.errorRejected ?? '');
    } catch (error) {
      showFieldError(this, messageOf(error, this));
    } finally {
      this.#busy = false;
      this.querySelector('[type="submit"]')?.removeAttribute('aria-busy');
    }
  }

  async #remove(button) {
    if (this.#busy) return;
    this.#busy = true;
    const drawer = this.closest('cart-drawer');
    // The removed tag takes its button with it: keyboard focus moves to the code field.
    if (button === document.activeElement) drawer?.holdFocus('discount-input');
    try {
      await cartApi.batch(async (cart) => {
        const codes = withoutCode(appliedCodes(await cart.get()), button.dataset.discountRemove);
        await cart.update({ discount: codes.join(',') });
      });
    } catch (error) {
      drawer?.releaseFocus();
      showFieldError(this, messageOf(error, this));
    } finally {
      this.#busy = false;
    }
  }
}

/**
 * <cart-note>: saves the order note on `change` (or when checkout is submitted), without a render. Text typed and left
 * before this module was defined has lost its `change`, so it is saved on upgrade.
 */
class CartNote extends HTMLElement {
  #saved;
  /** The save in flight, if any, so checkout can wait for it. */
  #save = null;

  constructor() {
    super();
    this.addEventListener('change', () => this.flush());
  }

  connectedCallback() {
    const field = this.querySelector('textarea');
    this.#saved = field?.defaultValue;
    // Still focused: its `change` is yet to come.
    if (field !== document.activeElement) this.flush();
  }

  /**
   * Saves the note when it differs from the last saved one.
   * @returns {Promise<unknown> | null} The save in flight.
   */
  flush() {
    const note = this.querySelector('textarea')?.value;
    if (note === undefined || note === this.#saved) return this.#save;
    this.#saved = note;
    showFieldError(this, '');
    const save = cartApi
      .update({ note }, { silent: true })
      .catch((error) => {
        this.#saved = undefined; // not saved: the next flush retries
        showFieldError(this, messageOf(error, this));
      })
      .finally(() => {
        if (this.#save === save) this.#save = null;
      });
    this.#save = save;
    return save;
  }
}

/** <cart-gift-wrap data-variant-id> (snippets/cart-extras.liquid): the checkbox adds or removes the gift wrap line. */
class CartGiftWrap extends HTMLElement {
  #ready = false;

  constructor() {
    super();
    this.addEventListener('change', (event) => this.#toggle(event.target));
  }

  connectedCallback() {
    // Ticked before this module was defined: that `change` is gone, so apply it now (first connection only).
    const box = this.querySelector('input[type="checkbox"]');
    if (!this.#ready && box && box.checked !== box.defaultChecked) this.#toggle(box);
    this.#ready = true;
  }

  async #toggle(box) {
    const wanted = box.checked;
    const id = Number(this.dataset.variantId);
    showFieldError(this, '');
    try {
      await (wanted ? cartApi.add([{ id, quantity: 1 }]) : cartApi.change({ id: String(id), quantity: 0 }));
    } catch (error) {
      box.checked = !wanted;
      showFieldError(this, messageOf(error, this));
    }
  }
}

/**
 * <cart-look>: "Complete your look" row. Cards come from the cart-drawer-look section, fetched once per product id on the
 * first open and cached; hidden until there is a card. Prev/next scroll one card (instantly under reduced motion).
 */
class CartLook extends HTMLElement {
  #off = () => {};

  constructor() {
    super();
    this.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest('[data-look-prev], [data-look-next]') : null;
      if (button && button.getAttribute('aria-disabled') !== 'true') this.#scroll(button.hasAttribute('data-look-next') ? 1 : -1);
    });
    this.addEventListener('scroll', () => this.#sync(), { capture: true, passive: true });
  }

  connectedCallback() {
    if (looks.has(this.dataset.productId) || this.closest('cart-drawer')?.isOpen) this.#load();
    else this.#off = on('overlay:change', ({ detail }) => detail.open && detail.source === 'cart-drawer' && this.#load());
  }

  disconnectedCallback() {
    this.#off();
  }

  async #load() {
    this.#off();
    const id = this.dataset.productId;
    if (!looks.has(id)) looks.set(id, fetchLook(id, this.dataset.url));
    const html = await looks.get(id);
    const list = this.querySelector('[data-look-list]');
    if (!this.isConnected || !list) return;
    list.innerHTML = html;
    this.hidden = !html;
    this.#sync();
  }

  #scroll(direction) {
    const list = this.querySelector('[data-look-list]');
    const card = list?.firstElementChild;
    if (!card) return;
    const style = getComputedStyle(list);
    const step = card.offsetWidth + (parseFloat(style.columnGap) || 0);
    list.scrollBy({ left: direction * (style.direction === 'rtl' ? -1 : 1) * step, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  #sync() {
    const list = this.querySelector('[data-look-list]');
    if (!list) return;
    const x = Math.abs(list.scrollLeft);
    this.querySelector('[data-look-prev]')?.setAttribute('aria-disabled', String(x < 1));
    this.querySelector('[data-look-next]')?.setAttribute('aria-disabled', String(x > list.scrollWidth - list.clientWidth - 1));
  }
}

/** @returns {Promise<string>} The look cards' markup, '' when there are none or the request failed (then retried next time). */
async function fetchLook(id, url) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    return Array.from(doc.querySelectorAll('[data-look-card]'), (card) => card.outerHTML).join('');
  } catch {
    looks.delete(id);
    return '';
  }
}

if (!customElements.get('cart-discount')) customElements.define('cart-discount', CartDiscount);
if (!customElements.get('cart-note')) customElements.define('cart-note', CartNote);
if (!customElements.get('cart-gift-wrap')) customElements.define('cart-gift-wrap', CartGiftWrap);
if (!customElements.get('cart-look')) customElements.define('cart-look', CartLook);
