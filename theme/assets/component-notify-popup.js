import { scrollLock } from '@theme/global';
import { NOTIFY_SESSION_KEY, notifyPopupStart } from '@theme/notify-popup-core';

/** How long the success message stays before the pop-up closes itself. */
const SUCCESS_MS = 1500;

/**
 * <notify-popup> (sections/notify-popup.liquid): the "Be first to the next drop" signup as a centred pop-up a few
 * seconds after a page opens, on every new visit (browser session), whether the shopper closed it or signed up last
 * time. Closing it (X, the dim layer, Esc) or signing up (its success message shows for SUCCESS_MS first) shuts it
 * for the rest of the visit: refreshes and other pages stay clear (sessionStorage). Any [data-notify-open] button
 * opens it again (the homepage hero's "Notify me of new drops" pill, sections/hero.liquid). The pop-up never opens over another overlay (cart, menu, quick view): it waits for
 * <html data-overlay> to clear. In the theme editor it opens while its section is selected and never touches storage.
 *
 * Not showModal(): a modal dialog makes the rest of the page inert and sits in the top layer, and Shopify's
 * storefront hCaptcha (which runs on submit) then cannot finish or show its challenge, so the signup hangs. The
 * pop-up is a non-modal <dialog> over its own dim layer instead, with the modal behaviour done here: page scroll
 * locked, focus moved in and kept in (Tab wraps), Esc and a click on the dim layer close it, focus goes back.
 */
class NotifyPopup extends HTMLElement {
  #dialog = null;
  #dim = null;
  #opener = null;
  #timer = 0;
  #design = false;
  #abort = new AbortController();

  connectedCallback() {
    this.#dialog = this.querySelector('dialog');
    this.#dim = this.querySelector('[data-notify-dim]');
    if (!this.#dialog) return;
    this.#design = Boolean(window.Shopify?.designMode);
    const signal = this.#abort.signal;

    this.#dialog.addEventListener('close', () => this.#onClose(), { signal });
    this.#dialog.addEventListener('keydown', (e) => this.#onKey(e), { signal });
    this.querySelector('[data-notify-close]')?.addEventListener('click', () => this.close(), { signal });
    this.#dim?.addEventListener('click', () => this.close(), { signal });
    // The hero's Notify pill (and any other [data-notify-open] button) opens the pop-up.
    document.addEventListener('click', (e) => {
      const opener = e.target instanceof Element && e.target.closest('[data-notify-open]');
      if (opener) this.open(opener);
    }, { signal });
    this.#watchSignup();

    if (this.#design) {
      document.addEventListener('shopify:section:select', (e) => e.target.contains(this) && this.open(), { signal });
      document.addEventListener('shopify:section:deselect', (e) => e.target.contains(this) && this.close(), { signal });
      return;
    }

    // Back from a normal post of this form: show Shopify's result inside the pop-up right away. Liquid renders the
    // result on <newsletter-form data-state>: 'success', or 'error' (Shopify refused it, e.g. a bad email or a failed
    // captcha) — a failed signup reopens at once with its error instead of waiting for the delay.
    // Shopify returns to the page with #<form id>, so only this form's result opens the pop-up (not the footer's).
    const form = this.querySelector('form');
    const state = this.querySelector('newsletter-form')?.dataset.state;
    const ours = Boolean(form) && location.hash === `#${form.id}`;
    if (ours && (state === 'success' || location.search.includes('customer_posted=true'))) {
      this.open();
      this.#timer = setTimeout(() => this.close(), SUCCESS_MS);
      return;
    }
    if (ours && state === 'error') {
      this.open();
      return;
    }

    const start = notifyPopupStart({
      sessionDone: this.#readSession() === '1',
      phone: matchMedia('(max-width: 749px)').matches,
      showOnMobile: this.dataset.mobile !== 'false',
    });
    if (start === 'manual') return;
    this.#timer = setTimeout(() => this.#openWhenFree(), (Number(this.dataset.delay) || 0) * 1000);
  }

  disconnectedCallback() {
    clearTimeout(this.#timer);
    this.#abort.abort();
  }

  /** @param {Element} [opener] */
  open(opener) {
    if (this.#dialog.open) return;
    if (this.dataset.formModule) import(this.dataset.formModule).catch(() => {});
    this.#opener = opener ?? null;
    opener?.setAttribute('aria-expanded', 'true');
    this.#dialog.show();
    if (this.#dim) this.#dim.hidden = false;
    scrollLock.lock();
    requestAnimationFrame(() => this.#dialog.classList.add('is-open'));
    // Focus the dialog itself (tabindex="-1"), never a text field: on phones that would pop the keyboard up over a
    // pop-up the visitor did not open. Tab moves into the form; screen readers start at the dialog's title.
    this.#dialog.focus({ preventScroll: true });
  }

  close() {
    if (this.#dialog?.open) this.#dialog.close();
  }

  /** Esc closes; Tab and Shift+Tab wrap inside the pop-up. */
  #onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = [...this.#dialog.querySelectorAll('button, input:not([type="hidden"]), a[href]')].filter((el) => !el.disabled && el.offsetParent);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  #openWhenFree() {
    // Something else is open (cart, menu, search, quick view all lock the page): look again in 2 s.
    if (document.documentElement.hasAttribute('data-overlay')) {
      this.#timer = setTimeout(() => this.#openWhenFree(), 2000);
      return;
    }
    this.open();
  }

  #onClose() {
    this.#dialog.classList.remove('is-open');
    if (this.#dim) this.#dim.hidden = true;
    scrollLock.unlock();
    this.#opener?.setAttribute('aria-expanded', 'false');
    if (this.#opener?.isConnected && !this.#opener.hidden) this.#opener.focus({ preventScroll: true });
    this.#opener = null;
    // Closed (or closed itself after a signup): it stays shut for the rest of the visit; the hero pill stays.
    if (!this.#design) this.#writeSession();
  }

  /** The shared signup marks success with data-state="success" on <newsletter-form>. */
  #watchSignup() {
    const host = this.querySelector('newsletter-form');
    if (!host) return;
    new MutationObserver(() => {
      if (host.dataset.state !== 'success' || !this.#dialog.open) return;
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.close(), SUCCESS_MS);
    }).observe(host, { attributes: true, attributeFilter: ['data-state'] });
  }

  #readSession() {
    try {
      return sessionStorage.getItem(NOTIFY_SESSION_KEY);
    } catch {
      return null;
    }
  }

  #writeSession() {
    try {
      sessionStorage.setItem(NOTIFY_SESSION_KEY, '1');
    } catch {
      /* storage blocked: the localStorage choice still applies */
    }
  }
}

if (!customElements.get('notify-popup')) customElements.define('notify-popup', NotifyPopup);
