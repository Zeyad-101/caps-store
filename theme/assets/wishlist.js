import { emit, on, motion } from '@theme/global';
import { createWishlist } from '@theme/wishlist-core';

const KEY = 'demo:wishlist';

/** localStorage when it is readable and writable, else a per-page-view Map. */
function pickStorage() {
  try {
    const { localStorage } = window;
    // Round-trip a throwaway key: some browsers read fine but throw on write.
    localStorage.setItem('demo:probe', '1');
    localStorage.removeItem('demo:probe');
    return localStorage;
  } catch {
    const memory = new Map();
    return { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) };
  }
}

const store = createWishlist(pickStorage(), { key: KEY });

/** Shared wishlist. `toggle` persists and announces `wishlist:changed` ({ handles }) on the bus. */
export const wishlist = {
  has: store.has,
  count: store.count,
  list: store.list,
  /** @param {string} handle @returns {boolean} true when now saved */
  toggle(handle) {
    const saved = store.toggle(handle);
    emit('wishlist:changed', { handles: store.list() });
    return saved;
  },
};

// Another tab changed the list (a null key means storage was cleared).
window.addEventListener('storage', (event) => {
  if (event.key === KEY || event.key === null) emit('wishlist:changed', { handles: store.list() });
});

/**
 * <wishlist-count>: the saved count. Hidden at 0. `data-format="paren"` renders "(n)".
 * Optional data-label-zero / -one / -other (with "[count]") relabel the enclosing link, since the badge is aria-hidden.
 */
class WishlistCount extends HTMLElement {
  #off = null;

  connectedCallback() {
    this.#off = on('wishlist:changed', () => this.#render());
    this.#render();
  }

  disconnectedCallback() {
    this.#off?.();
    this.#off = null;
  }

  #render() {
    const count = store.count();
    this.hidden = count === 0;
    this.textContent = count === 0 ? '' : this.dataset.format === 'paren' ? `(${count})` : String(count);

    const { labelZero, labelOne, labelOther } = this.dataset;
    const template = count === 0 ? labelZero : count === 1 ? labelOne : labelOther;
    if (template) this.closest('a')?.setAttribute('aria-label', template.replace('[count]', count));
  }
}

/**
 * <wishlist-button data-handle data-label-add data-label-remove>: toggles one product.
 * Uses its child <button> (creates one if absent); `aria-pressed` and `aria-label` follow the saved state.
 */
class WishlistButton extends HTMLElement {
  #off = null;
  #button = null;

  connectedCallback() {
    this.#button = this.querySelector('button');
    if (!this.#button) {
      this.#button = document.createElement('button');
      this.#button.type = 'button';
      this.append(this.#button);
    }
    this.#button.addEventListener('click', this.#toggle);
    this.#off = on('wishlist:changed', () => this.#render());
    this.#render();
  }

  disconnectedCallback() {
    this.#button?.removeEventListener('click', this.#toggle);
    this.#off?.();
    this.#off = null;
  }

  #toggle = (event) => {
    // The heart sits on top of a card link: never navigate.
    event.preventDefault();
    event.stopPropagation();
    wishlist.toggle(this.dataset.handle);
    // The heart pops only on a save made here, not when an already saved one renders.
    if (store.has(this.dataset.handle)) {
      motion(this.#button.querySelector('svg'), [{ transform: 'scale(.6)' }, { transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 360, easing: 'ease-out' });
    }
  };

  #render() {
    const saved = store.has(this.dataset.handle);
    // One stable name; aria-pressed carries the state ("Save … to wishlist, pressed"). Swapping the label as well
    // made screen readers announce "Remove …, pressed", which reads as the opposite state.
    this.#button.setAttribute('aria-pressed', String(saved));
    if (this.dataset.labelAdd) this.#button.setAttribute('aria-label', this.dataset.labelAdd);
  }
}

if (!customElements.get('wishlist-count')) customElements.define('wishlist-count', WishlistCount);
if (!customElements.get('wishlist-button')) customElements.define('wishlist-button', WishlistButton);
