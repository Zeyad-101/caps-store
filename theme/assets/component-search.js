import { debounce, emit, on, scrollLock } from '@theme/global';
import { addRecent, nextIndex, shouldQuery, suggestUrl } from '@theme/search-core';

const DEBOUNCE = 250;
const SLIDE = 240;
const RECENT_KEY = 'demo:recent-searches';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * <predictive-search>: a non-modal panel under the header from 768px, a modal sheet below. Imported on first intent by
 * sections/predictive-search.liquid. Combobox over one listbox; one scroll lock, released synchronously on close so a
 * cart drawer opening right after finds it at depth 1.
 */
class PredictiveSearch extends HTMLElement {
  #dialog = null;
  #input = null;
  #results = null;
  #start = null;
  #status = null;
  #clear = null;
  #dim = null;
  #header = null;
  #openers = [];
  #opener = null;
  #abort = null;
  #controller = null;
  #unsubscribe = [];
  #cache = new Map();
  #startRequest = null;
  #active = -1;
  #opened = false;
  #closing = false;
  #restoreFocus = true;
  #ownsChrome = false;
  #closeTimer = 0;
  #desktop = window.matchMedia('(min-width: 768px)');

  connectedCallback() {
    this.#dialog = this.querySelector(':scope > dialog');
    this.#input = this.querySelector('#PredictiveSearchInput');
    this.#results = this.querySelector('[data-search-results]');
    this.#start = this.querySelector('[data-search-start]');
    this.#status = this.querySelector('[data-search-status]');
    this.#clear = this.querySelector('[data-search-clear]');
    this.#dim = this.querySelector('[data-search-dim]');
    if (!this.#dialog || !this.#input || !this.#results || !this.#start) return;

    this.#abort = new AbortController();
    const { signal } = this.#abort;
    this.#header = document.querySelector('sticky-header');

    this.#openers = [...document.querySelectorAll('[data-search-open]')];
    for (const opener of this.#openers) {
      opener.setAttribute('role', 'button');
      opener.setAttribute('aria-expanded', 'false');
      opener.addEventListener('click', (event) => this.#onOpenerClick(event, opener), { signal });
      opener.addEventListener('keydown', (event) => event.key === ' ' && (event.preventDefault(), opener.click()), { signal });
      opener.addEventListener('pointerenter', () => this.#loadStart(), { once: true, signal });
      opener.addEventListener('focus', () => this.#loadStart(), { once: true, signal });
    }

    const search = debounce(() => this.#search(), DEBOUNCE);
    this.#input.addEventListener(
      'input',
      () => {
        this.#syncClear();
        this.#setActive(-1);
        if (shouldQuery(this.#input.value)) search();
        else this.#showStart();
      },
      { signal },
    );
    this.#input.addEventListener('keydown', (event) => this.#onKeydown(event), { signal });
    this.querySelector('form').addEventListener('submit', (event) => this.#onSubmit(event), { signal });
    this.#clear?.addEventListener('click', () => this.#clearInput(), { signal });
    this.#dialog.addEventListener('click', (event) => this.#onClick(event), { signal });
    this.#dialog.addEventListener(
      'cancel',
      (event) => {
        event.preventDefault();
        this.close();
      },
      { signal },
    );
    this.#dialog.addEventListener('close', () => this.#teardown(), { signal });
    this.#dialog.addEventListener('focusout', (event) => this.#onFocusOut(event), { signal });
    this.#dialog.addEventListener('keydown', (event) => this.#onTab(event), { signal });
    this.#dim?.addEventListener('pointerdown', () => this.close(), { signal });
    document.addEventListener('pointerdown', (event) => this.#onOutsidePointer(event), { signal });
    document.addEventListener('keydown', (event) => this.#onDocumentKeydown(event), { signal });
    this.#desktop.addEventListener('change', () => this.close({ immediate: true }), { signal });

    // Any other overlay (or a quick add) closes search first.
    this.#unsubscribe = [
      on('overlay:change', ({ detail }) => detail.open && detail.source !== 'search' && this.close({ restoreFocus: false, immediate: true })),
      on('cart:updated', () => this.close({ immediate: true })),
      on('cart:open', () => this.close({ immediate: true })),
    ];
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#controller?.abort();
    clearTimeout(this.#closeTimer);
    for (const off of this.#unsubscribe) off();
    this.#unsubscribe = [];
    this.#teardown();
  }

  get isOpen() {
    return this.#opened;
  }

  prefetch() {
    this.#loadStart();
  }

  /** @param {Element} [opener] Focus returns to it. */
  open(opener) {
    if (!this.#dialog || this.#opened) return;
    this.#opener = opener ?? this.#openers[0] ?? null;
    clearTimeout(this.#closeTimer);
    this.#closing = false;
    this.#opened = true;

    this.#input.value = '';
    this.#syncClear();
    this.#showStart();
    this.#loadStart();

    if (this.#desktop.matches) {
      document.documentElement.setAttribute('data-overlay-panel', ''); // not modal: base.css keeps the scrollbar gutter
      this.#dialog.style.setProperty('--search-top', `${Math.max(0, this.#header?.getBoundingClientRect().bottom ?? 0)}px`);
      this.#dialog.show();
      // The mega menu's solid bar; only taken (and released) when the mega menu does not hold it.
      this.#ownsChrome = !!this.#header && !this.#header.classList.contains('is-menu-open');
      this.#header?.classList.add('is-menu-open');
      if (this.#dim) this.#dim.hidden = false;
    } else {
      this.#dialog.showModal();
    }
    scrollLock.lock();
    for (const el of this.#openers) el.setAttribute('aria-expanded', 'true');
    emit('overlay:change', { open: true, source: 'search' });

    void this.#dialog.offsetWidth;
    this.#dialog.classList.add('is-open');
    this.#dim?.classList.add('is-visible');
    this.#input.focus({ preventScroll: true });
  }

  /** @param {{ restoreFocus?: boolean, immediate?: boolean }} [options] */
  close({ restoreFocus = true, immediate = false } = {}) {
    if (!this.#opened) return;
    if (this.#closing && !immediate) return;
    this.#closing = true;
    this.#restoreFocus = restoreFocus;
    this.#controller?.abort();
    clearTimeout(this.#closeTimer);
    this.#dialog.classList.remove('is-open');
    this.#dim?.classList.remove('is-visible');
    if (immediate || reducedMotion()) this.#dialog.close();
    else this.#closeTimer = setTimeout(() => this.#dialog.close(), SLIDE);
    // `close` fires later: release the lock now, before anything else opens.
    if (immediate || reducedMotion()) this.#teardown();
  }

  /** Once per opening, however it closed. */
  #teardown() {
    if (!this.#opened) return;
    this.#opened = false;
    this.#closing = false;
    clearTimeout(this.#closeTimer);
    if (this.#dialog.open) this.#dialog.close();
    this.#dialog.classList.remove('is-open');
    if (this.#dim) {
      this.#dim.classList.remove('is-visible');
      this.#dim.hidden = true;
    }
    if (this.#ownsChrome && !this.#megaOpen()) this.#header?.classList.remove('is-menu-open');
    this.#ownsChrome = false;
    document.documentElement.removeAttribute('data-overlay-panel');
    for (const el of this.#openers) el.setAttribute('aria-expanded', 'false');
    this.#setActive(-1);
    scrollLock.unlock();
    emit('overlay:change', { open: false, source: 'search' });
    if (this.#restoreFocus) this.#opener?.focus({ preventScroll: true });
    this.#restoreFocus = true;
  }

  #megaOpen() {
    return [...document.querySelectorAll('mega-menu')].some((menu) => menu.isOpen);
  }

  #onOpenerClick(event, opener) {
    // Modified clicks keep the link.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (this.#opened) this.close();
    else this.open(opener);
  }

  #onOutsidePointer(event) {
    if (!this.#opened || !this.#desktop.matches) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target || this.#dialog.contains(target) || target.closest('[data-search-open]')) return;
    this.close();
  }

  /** Desktop: focus moving elsewhere closes the panel and stays there. */
  #onFocusOut(event) {
    const next = event.relatedTarget;
    if (!this.#opened || this.#closing || !this.#desktop.matches || !(next instanceof Element)) return;
    if (this.#dialog.contains(next) || next.closest('[data-search-open]')) return;
    this.close({ restoreFocus: false });
  }

  /** Desktop: Tab off either end closes the panel, focus back to the icon. */
  #onTab(event) {
    if (event.key !== 'Tab' || !this.#opened || !this.#desktop.matches) return;
    const focusable = [...this.#dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled])')].filter(
      (el) => el.tabIndex >= 0 && el.checkVisibility?.() !== false,
    );
    const edge = event.shiftKey ? focusable[0] : focusable.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    this.close();
  }

  #onDocumentKeydown(event) {
    if (event.key !== 'Escape' || !this.#opened) return;
    event.preventDefault();
    this.close();
  }

  #onClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('[data-search-close]')) {
      this.close();
      return;
    }
    if (target.closest('[data-search-recent-clear]')) {
      this.#storeRecents([]);
      this.#renderRecents();
      this.#input.focus({ preventScroll: true });
      return;
    }
    const term = target.closest('[data-search-term]')?.dataset.searchTerm;
    if (term) this.#remember(term);
  }

  #onSubmit(event) {
    const q = this.#input.value.trim();
    if (!q) {
      event.preventDefault();
      return;
    }
    this.#remember(q);
  }

  #clearInput() {
    this.#input.value = '';
    this.#syncClear();
    this.#showStart();
    this.#input.focus({ preventScroll: true });
  }

  #syncClear() {
    if (this.#clear) this.#clear.hidden = this.#input.value === '';
  }


  #options() {
    return [...this.#results.querySelectorAll('[role="option"]')].filter((option) =>
      option.checkVisibility ? option.checkVisibility() : option.offsetParent !== null,
    );
  }

  #onKeydown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const options = this.#options();
      if (!options.length) return;
      event.preventDefault();
      this.#setActive(nextIndex(this.#active, event.key === 'ArrowDown' ? 1 : -1, options.length), options);
    } else if (event.key === 'Enter' && this.#active >= 0) {
      const option = this.#options()[this.#active];
      if (!option) return;
      event.preventDefault();
      option.click();
    }
  }

  /** @param {number} index -1 clears. */
  #setActive(index, options = this.#options()) {
    for (const option of this.#results.querySelectorAll('.is-active')) {
      option.classList.remove('is-active');
      option.removeAttribute('aria-selected');
    }
    this.#active = index;
    const option = options[index];
    if (!option) {
      this.#input.removeAttribute('aria-activedescendant');
      return;
    }
    option.classList.add('is-active');
    option.setAttribute('aria-selected', 'true');
    this.#input.setAttribute('aria-activedescendant', option.id);
    (option.closest('.search-option') ?? option).scrollIntoView({ block: 'nearest' });
  }


  async #search() {
    if (!this.#opened || this.#closing) return;
    const q = this.#input.value.trim();
    if (!shouldQuery(q)) return;
    const key = q.toLowerCase();
    this.#controller?.abort();

    const cached = this.#cache.get(key);
    if (cached !== undefined) {
      this.#render(cached, key);
      return;
    }

    const controller = new AbortController();
    this.#controller = controller;
    this.#results.setAttribute('aria-busy', 'true');
    try {
      const limit = Number(this.dataset.limit) || 6;
      const response = await fetch(suggestUrl(this.dataset.root ?? '/', q, limit), { signal: controller.signal });
      if (!response.ok) throw new Error(String(response.status));
      const html = await response.text();
      this.#cache.set(key, html);
      if (!controller.signal.aborted) this.#render(html, key);
    } catch (error) {
      // A failed request leaves the last results.
      if (error.name !== 'AbortError') this.#results.removeAttribute('aria-busy');
    } finally {
      if (this.#controller === controller) this.#results.removeAttribute('aria-busy');
    }
  }

  #render(html, key) {
    // Stale response.
    if (!this.#opened || this.#closing || this.#input.value.trim().toLowerCase() !== key) return;
    const payload = new DOMParser().parseFromString(html, 'text/html').querySelector('[data-search-payload]');
    if (!payload) return;
    this.#results.replaceChildren(payload);
    this.#results.hidden = false;
    this.#start.hidden = true;
    this.#setActive(-1);
    this.#input.setAttribute('aria-expanded', String(payload.querySelector('[role="option"]') !== null));
    const { status, statusDesktop, statusMobile } = payload.dataset; // no-results has one status for both layouts
    this.#status.textContent = (this.#desktop.matches ? statusDesktop : statusMobile) ?? status ?? '';
    this.#results.removeAttribute('aria-busy');
  }

  #showStart() {
    this.#controller?.abort();
    this.#results.hidden = true;
    this.#start.hidden = false;
    this.#input.setAttribute('aria-expanded', 'false');
    this.#input.removeAttribute('aria-activedescendant');
    this.#status.textContent = '';
    this.#renderRecents();
  }


  #loadStart() {
    this.#startRequest ??= fetch(`${this.dataset.root ?? '/'}?section_id=search-start`)
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error(String(response.status)))))
      .then((html) => {
        const payload = new DOMParser().parseFromString(html, 'text/html').querySelector('[data-search-payload]');
        if (!payload) throw new Error('no payload');
        this.#start.replaceChildren(payload);
        this.#renderRecents();
      })
      .catch(() => {
        this.#startRequest = null; // retry on the next open
      });
  }

  #recents() {
    try {
      const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
      return Array.isArray(list) ? list.filter((item) => typeof item === 'string') : [];
    } catch {
      return [];
    }
  }

  #storeRecents(list) {
    try {
      if (list.length) localStorage.setItem(RECENT_KEY, JSON.stringify(list));
      else localStorage.removeItem(RECENT_KEY);
    } catch {
      // Storage can be blocked or full: recents are a convenience.
    }
  }

  #remember(term) {
    this.#storeRecents(addRecent(this.#recents(), term));
  }

  #renderRecents() {
    const block = this.#start.querySelector('[data-search-recent]');
    const template = block?.querySelector('template');
    const list = block?.querySelector('[data-search-recent-list]');
    if (!block || !template || !list) return;
    const recents = this.#recents();
    block.hidden = recents.length === 0;
    list.replaceChildren(
      ...recents.map((term) => {
        const item = template.content.firstElementChild.cloneNode(true);
        const link = item.querySelector('a');
        link.href = (template.dataset.href ?? '') + encodeURIComponent(term);
        link.dataset.searchTerm = term;
        link.querySelector('span').textContent = term;
        return item;
      }),
    );
  }
}

if (!customElements.get('predictive-search')) customElements.define('predictive-search', PredictiveSearch);
