import { cartApi, emit } from '@theme/global';

/**
 * <product-form data-error="...">: ajax quick add for one product card. Wraps the card's media and info, so it
 * contains the add <form> (hidden id + quantity), an optional pointer-only [data-quick-add-proxy] button and the
 * [data-product-form-error] live region. Without JS the form posts normally to the cart.
 *
 * Submit -> cartApi.add (which emits cart:updated) -> emit('cart:open'). While pending the buttons carry
 * aria-busy and a second submit is ignored. A failure shows Shopify's shopper-facing description when it sent one,
 * else the localized data-error text, in the role="alert" region, and re-reads the cart (a refused add may be partial).
 */
class ProductForm extends HTMLElement {
  #busy = false;
  #abort = null;

  connectedCallback() {
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    this.querySelector('form')?.addEventListener('submit', (event) => this.#submit(event), { signal });
    // The hover bar is a pointer shortcut for the same form.
    this.querySelector('[data-quick-add-proxy]')?.addEventListener('click', () => this.querySelector('form')?.requestSubmit(), {
      signal,
    });
  }

  disconnectedCallback() {
    this.#abort?.abort();
  }

  async #submit(event) {
    const form = event.currentTarget;
    event.preventDefault();
    if (this.#busy) return;

    this.#setBusy(true);
    this.#showError('');
    try {
      const data = new FormData(form);
      // A size chip is the submitter and carries the variant id itself.
      const id = event.submitter?.name == 'id' ? event.submitter.value : data.get('id');
      await cartApi.add([{ id: Number(id), quantity: Number(data.get('quantity')) || 1 }]);
      emit('cart:open');
    } catch (error) {
      // add.js can add part of the quantity before refusing ("Only 2 items were added"): re-read the cart so the
      // badge and drawer show what is really in it. Shopify's own description is shopper-facing; prefer it.
      if (error?.status) cartApi.update({}).catch(() => {});
      this.#showError(error?.description || this.dataset.error || '');
    } finally {
      this.#setBusy(false);
    }
  }

  #setBusy(busy) {
    this.#busy = busy;
    for (const button of this.querySelectorAll('form [type="submit"]:not(:disabled), [data-quick-add-proxy]')) {
      if (busy) button.setAttribute('aria-busy', 'true');
      else button.removeAttribute('aria-busy');
    }
  }

  /** @param {string} message Empty clears the error. */
  #showError(message) {
    const body = this.querySelector('[data-product-form-error] .product-card__error-body');
    const text = this.querySelector('[data-product-form-error-text]');
    if (!body || !text) return;
    text.textContent = message;
    body.hidden = !message;
  }
}

if (!customElements.get('product-form')) customElements.define('product-form', ProductForm);
