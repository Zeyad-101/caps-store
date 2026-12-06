/**
 * <newsletter-form>: the footer and pop-up signups. The browser's own validation decides, shown as the theme's
 * error line instead of the browser bubble; a valid form then posts normally so Shopify's captcha runs, and Liquid
 * renders the result (form.posted_successfully? / form.errors) when the page comes back.
 * Messages come from data-invalid / data-success. State lives in data-state (idle | success | error).
 */
import { bindPhoneFields, phoneTag } from '@theme/phone-core';

// A post that never leaves the page (the captcha challenge closed, a blocked request) unlocks after this long.
const UNLOCK_MS = 8000;

class NewsletterForm extends HTMLElement {
  #busy = false;
  #abort = null;
  #form = null;
  #unlockTimer = 0;

  connectedCallback() {
    this.#abort = new AbortController();
    const form = this.querySelector('form');
    const input = this.querySelector('input[type="email"]');
    if (!form || !input) return;
    const fields = [...form.querySelectorAll('input:not([type="hidden"])')];

    // The browser's own validation stays on: it stops the submit before any listener runs, including Shopify's
    // captcha script, which otherwise posts the form itself. Each field's "invalid" event swaps the browser bubble
    // for the error state; the first invalid field (document order) is the one shown and focused.
    form.addEventListener(
      'invalid',
      (event) => {
        event.preventDefault();
        if (this.dataset.state === 'error') return;
        this.#setState('error', event.target);
        event.target.focus();
      },
      { capture: true, signal: this.#abort.signal },
    );
    this.#form = form;
    // Phone (pop-up signup): Arabic digits, spaces and dashes accepted, normalized to Western digits before the
    // browser validates and before the post, then carried as an extra customer tag (phone-<digits>). Tags are
    // added, never replaced, so signing up twice cannot wipe a customer note or other tags.
    const tags = form.querySelector('[data-signup-tags]');
    bindPhoneFields(form, (_input, value) => {
      if (tags) tags.value = [tags.dataset.base, phoneTag(value)].filter(Boolean).join(', ');
    });
    form.addEventListener('submit', (event) => this.#submit(event, form), { signal: this.#abort.signal });
    // Back/forward cache: the page comes back exactly as it was left, mid-submit. Unlock it.
    window.addEventListener('pageshow', () => this.#unlock(), { signal: this.#abort.signal });
    for (const field of fields) {
      field.addEventListener('input', () => this.dataset.state === 'error' && this.#setState('idle', field), {
        signal: this.#abort.signal,
      });
    }
  }

  disconnectedCallback() {
    this.#abort?.abort();
    clearTimeout(this.#unlockTimer);
  }

  /** Lets the form be sent again (after a result, on pageshow, or when a post never navigated away). */
  #unlock() {
    clearTimeout(this.#unlockTimer);
    this.#busy = false;
    this.#form?.removeAttribute('aria-busy');
  }

  /**
   * A valid form posts normally (no fetch): Shopify's storefront captcha only adds its token on a real submit, and a
   * fetch without it comes back "400 Missing CAPTCHA token". The page returns with customer_posted=true and Liquid
   * renders the success line; the pop-up reopens on it (component-notify-popup.js).
   */
  #submit(event, form) {
    if (this.#busy) {
      event.preventDefault();
      return;
    }
    this.#busy = true;
    form.setAttribute('aria-busy', 'true');
    this.#unlockTimer = setTimeout(() => this.#unlock(), UNLOCK_MS);
  }

  #setState(state, input) {
    if (state !== 'idle') this.#unlock();
    const error = this.querySelector('[data-newsletter-error]');
    const success = this.querySelector('[data-newsletter-success]');
    if (error) error.textContent = state === 'error' ? input.dataset.invalid || this.dataset.invalid : '';
    for (const field of this.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
    if (state === 'error') input.setAttribute('aria-invalid', 'true');
    this.dataset.state = state;
    if (!success) return;
    // The status region is always rendered; set its text a frame after the state flip so the change is announced.
    success.textContent = '';
    if (state === 'success') requestAnimationFrame(() => (success.textContent = this.dataset.success));
  }
}

if (!customElements.get('newsletter-form')) customElements.define('newsletter-form', NewsletterForm);
