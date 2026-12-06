import { emit, on, scrollLock, setCartCount, whenStyled } from '@theme/global';
import { visibleItemCount } from '@theme/cart-core';

// Header cart badge (the gift wrap line is not counted).
on('cart:updated', ({ detail }) => {
  if (!detail?.cart) return;
  const giftId = Number(document.querySelector('cart-drawer')?.dataset.giftWrapVariant) || undefined;
  setCartCount(visibleItemCount(detail.cart, giftId));
});

/** <sticky-header>: `is-scrolled` once a sentinel placed before the section leaves the viewport (overlay mode only). */
class StickyHeader extends HTMLElement {
  #observer = null;
  #sentinel = null;

  connectedCallback() {
    if (this.dataset.mode !== 'overlay') return;

    const wrapper = this.closest('.shopify-section') ?? this.parentElement;
    if (!wrapper) return;

    // Reused on reconnect.
    this.#sentinel ??= wrapper.querySelector('[data-header-sentinel]') ?? this.#createSentinel();
    wrapper.before(this.#sentinel);

    this.#observer = new IntersectionObserver(([entry]) => {
      const scrolled = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      this.classList.toggle('is-scrolled', scrolled);
    });
    this.#observer.observe(this.#sentinel);
  }

  disconnectedCallback() {
    this.#observer?.disconnect();
    this.#observer = null;
    this.#sentinel?.remove();
  }

  #createSentinel() {
    const sentinel = document.createElement('div');
    sentinel.className = 'header-sentinel';
    sentinel.dataset.headerSentinel = '';
    sentinel.setAttribute('aria-hidden', 'true');
    return sentinel;
  }
}

if (!customElements.get('sticky-header')) customElements.define('sticky-header', StickyHeader);

const OPEN_DELAY = 120;
const CLOSE_DELAY = 200;
const FADE = 200;

let activeMenu = null;

/** <mega-menu>: a non-modal disclosure; hover (fine pointers) or click, closed by leave, Esc, outside press or focus out. */
class MegaMenu extends HTMLElement {
  #trigger = null;
  #panel = null;
  #header = null;
  #dim = null;
  #openTimer = 0;
  #closeTimer = 0;
  #hideTimer = 0;
  #dimTimer = 0;
  /** 'hover' | 'click' | 'key'; 'click' pins it open. */
  #via = 'key';
  #abort = null;

  get isOpen() {
    return this.#trigger?.getAttribute('aria-expanded') === 'true';
  }

  connectedCallback() {
    this.#trigger = this.querySelector(':scope > button[aria-controls]');
    this.#panel = this.querySelector(':scope > .mega');
    if (!this.#trigger || !this.#panel) return;

    this.#header = this.closest('sticky-header');
    this.#dim = this.#header?.querySelector('[data-mega-dim]') ?? null;

    this.#abort = new AbortController();
    const { signal } = this.#abort;

    this.#trigger.addEventListener('click', (event) => this.#onClick(event), { signal });
    this.addEventListener('pointerenter', (event) => this.#onPointerEnter(event), { signal });
    this.addEventListener('pointerleave', (event) => this.#onPointerLeave(event), { signal });
    this.addEventListener('focusout', (event) => this.#onFocusOut(event), { signal });
    document.addEventListener('pointerdown', (event) => this.#onOutsidePointer(event), { signal });
    document.addEventListener('keydown', (event) => this.#onKeydown(event), { signal });
    window
      .matchMedia('(min-width: 1024px)')
      .addEventListener('change', (event) => event.matches || this.close(), { signal });
  }

  disconnectedCallback() {
    this.#abort?.abort();
    this.#clearTimers();
    if (activeMenu === this) {
      activeMenu = null;
      this.#setChrome(false);
    }
  }

  open(via = 'key') {
    this.#clearTimers();
    if (this.isOpen) return;

    if (activeMenu && activeMenu !== this) activeMenu.#collapse(true);
    const wasIdle = activeMenu === null;
    activeMenu = this;
    this.#via = via;

    this.#panel.hidden = false;
    this.#trigger.setAttribute('aria-expanded', 'true');
    if (wasIdle) this.#setChrome(true);
    // Style flush: a starting frame for the transition.
    void this.#panel.offsetWidth;
    this.#panel.classList.add('is-open');
    this.#dim?.classList.add('is-visible');
  }

  close() {
    this.#clearTimers();
    if (!this.isOpen) return;
    this.#collapse(false);
    activeMenu = null;
    this.#setChrome(false);
    this.#dim?.classList.remove('is-visible');
    this.#scheduleHide();
  }

  #collapse(immediate) {
    this.#trigger.setAttribute('aria-expanded', 'false');
    this.#panel.classList.remove('is-open');
    if (immediate || this.#reducedMotion()) {
      this.#panel.hidden = true;
    } else {
      this.#hideTimer = setTimeout(() => {
        this.#panel.hidden = true;
      }, FADE);
    }
  }

  #scheduleHide() {
    const dim = this.#dim;
    if (!dim) return;
    const hide = () => {
      if (activeMenu === null) dim.hidden = true;
    };
    if (this.#reducedMotion()) hide();
    else this.#dimTimer = setTimeout(hide, FADE);
  }

  #setChrome(open) {
    this.#header?.classList.toggle('is-menu-open', open);
    if (open && this.#dim) this.#dim.hidden = false;
    emit('overlay:change', { open, source: 'mega-menu' });
  }

  #clearTimers() {
    clearTimeout(this.#openTimer);
    clearTimeout(this.#closeTimer);
    clearTimeout(this.#hideTimer);
    clearTimeout(this.#dimTimer);
  }

  #reducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  #isHover(event) {
    return event.pointerType === 'mouse' && window.matchMedia('(hover: hover)').matches;
  }

  #onClick(event) {
    if (this.isOpen) {
      // A click right after hover-opening pins instead of closing.
      if (this.#via === 'hover' && event.detail !== 0) this.#via = 'click';
      else this.close();
      return;
    }
    this.open(event.detail === 0 ? 'key' : 'click');
  }

  #onPointerEnter(event) {
    if (!this.#isHover(event)) return;
    clearTimeout(this.#closeTimer);
    if (this.isOpen) return;
    clearTimeout(this.#openTimer);
    this.#openTimer = setTimeout(() => this.open('hover'), OPEN_DELAY);
  }

  #onPointerLeave(event) {
    if (!this.#isHover(event)) return;
    clearTimeout(this.#openTimer);
    if (!this.isOpen) return;
    // Pinned, or keyboard-opened with focus inside: mouse-leave keeps it open.
    if (this.#via === 'click') return;
    if (this.#via === 'key' && this.contains(document.activeElement)) return;
    clearTimeout(this.#closeTimer);
    this.#closeTimer = setTimeout(() => this.close(), CLOSE_DELAY);
  }

  #onFocusOut(event) {
    const next = event.relatedTarget;
    // A null target is left to the pointerdown handler.
    if (this.isOpen && next && !this.contains(next)) this.close();
  }

  #onOutsidePointer(event) {
    if (this.isOpen && !this.contains(event.target)) this.close();
  }

  #onKeydown(event) {
    if (event.key !== 'Escape' || !this.isOpen) return;
    if (this.contains(document.activeElement)) this.#trigger.focus();
    this.close();
  }
}

if (!customElements.get('mega-menu')) customElements.define('mega-menu', MegaMenu);

const DRAWER_SLIDE = 300;
const DRAWER_LEVEL_SLIDE = 240;
const SWIPE_DISTANCE = 60;

/** <menu-drawer>: the mobile menu, a modal <dialog> with level 2 panels (level 1 goes inert under them). */
class MenuDrawer extends HTMLElement {
  #dialog = null;
  #root = null;
  #openers = [];
  #opener = null;
  #abort = null;
  #locked = false;
  #closing = false;
  #closeTimer = 0;
  #level2 = null;
  #hideTimers = new Map();
  #swipe = null;

  connectedCallback() {
    this.#dialog = this.querySelector(':scope > dialog');
    this.#root = this.querySelector('[data-menu-root]');
    if (!this.#dialog || !this.#root) return;

    this.#abort = new AbortController();
    const { signal } = this.#abort;

    this.#openers = [...document.querySelectorAll('[data-menu-open]')];
    for (const opener of this.#openers) {
      opener.addEventListener('click', () => this.open(opener), { signal });
    }

    this.#dialog.addEventListener('click', (event) => this.#onClick(event), { signal });
    // Esc: close() so the slide-out plays.
    this.#dialog.addEventListener(
      'cancel',
      (event) => {
        event.preventDefault();
        this.close();
      },
      { signal },
    );
    this.#dialog.addEventListener('close', () => this.#onClosed(), { signal });
    this.#dialog.addEventListener('pointerdown', (event) => this.#onPointerDown(event), { signal });
    this.#dialog.addEventListener('pointerup', (event) => this.#onPointerUp(event), { signal });
    this.#dialog.addEventListener('pointercancel', () => (this.#swipe = null), { signal });
    window
      .matchMedia('(min-width: 1024px)')
      .addEventListener('change', (event) => event.matches && this.close(true), { signal });
  }

  disconnectedCallback() {
    this.#abort?.abort();
    clearTimeout(this.#closeTimer);
    for (const timer of this.#hideTimers.values()) clearTimeout(timer);
    this.#hideTimers.clear();
    this.#release();
  }

  get isOpen() {
    return this.#dialog?.open === true;
  }

  /** @param {Element} [opener] Focus returns to it. */
  open(opener) {
    if (!this.#dialog || this.#dialog.open) return;
    whenStyled(() => this.#show(opener)); // never an unstyled dialog
  }

  #show(opener) {
    if (this.#dialog.open) return;
    this.#opener = opener ?? this.#openers[0] ?? null;
    clearTimeout(this.#closeTimer);
    this.#closing = false;

    this.#dialog.showModal();
    this.#setExpanded(true);
    if (!this.#locked) {
      this.#locked = true;
      scrollLock.lock();
      emit('overlay:change', { open: true, source: 'menu-drawer' });
    }
    void this.#dialog.offsetWidth;
    this.#dialog.classList.add('is-open');
    this.#root.querySelector('[data-menu-close]')?.focus();
  }

  /** @param {boolean} [immediate] Skip the slide-out (viewport change). */
  close(immediate = false) {
    if (!this.#dialog?.open) return;
    if (this.#closing && !immediate) return;
    this.#closing = true;
    clearTimeout(this.#closeTimer);
    this.#dialog.classList.remove('is-open');
    if (immediate || this.#reducedMotion()) this.#dialog.close();
    else this.#closeTimer = setTimeout(() => this.#dialog.close(), DRAWER_SLIDE);
  }

  #onClosed() {
    clearTimeout(this.#closeTimer);
    this.#closing = false;
    this.#dialog.classList.remove('is-open');
    this.#resetLevel2();
    this.#setExpanded(false);
    this.#release();
    this.#opener?.focus({ preventScroll: true });
  }

  #release() {
    if (!this.#locked) return;
    this.#locked = false;
    scrollLock.unlock();
    emit('overlay:change', { open: false, source: 'menu-drawer' });
  }

  #setExpanded(expanded) {
    for (const opener of this.#openers) opener.setAttribute('aria-expanded', String(expanded));
  }

  #reducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  #onClick(event) {
    // A click on the dialog itself is the backdrop.
    if (event.target === this.#dialog) {
      this.close();
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const trigger = target?.closest('[data-menu-level2]');
    if (trigger) this.#openLevel2(trigger);
    else if (target?.closest('[data-menu-back]')) this.#closeLevel2();
    else if (target?.closest('[data-menu-close]')) this.close();
  }

  #openLevel2(trigger) {
    const panel = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
    if (!panel || this.#level2) return;

    clearTimeout(this.#hideTimers.get(panel));
    panel.hidden = false;
    void panel.offsetWidth;
    panel.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    this.#level2 = { panel, trigger };
    // Focus first: inert would drop it.
    panel.querySelector('[data-menu-title]')?.focus({ preventScroll: true });
    this.#root.inert = true;
  }

  #closeLevel2() {
    if (!this.#level2) return;
    const { panel, trigger } = this.#level2;
    this.#level2 = null;
    this.#root.inert = false;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.focus({ preventScroll: true });
    panel.classList.remove('is-open');
    this.#hide(panel, this.#reducedMotion() ? 0 : DRAWER_LEVEL_SLIDE);
  }

  #resetLevel2() {
    if (!this.#level2) return;
    const { panel, trigger } = this.#level2;
    this.#level2 = null;
    this.#root.inert = false;
    trigger.setAttribute('aria-expanded', 'false');
    panel.classList.remove('is-open');
    this.#hide(panel, 0);
  }

  #hide(panel, delay) {
    clearTimeout(this.#hideTimers.get(panel));
    if (delay === 0) {
      panel.hidden = true;
      return;
    }
    this.#hideTimers.set(
      panel,
      setTimeout(() => {
        panel.hidden = true;
      }, delay),
    );
  }

  #onPointerDown(event) {
    if (event.pointerType === 'mouse') return;
    this.#swipe = { x: event.clientX, y: event.clientY };
  }

  #onPointerUp(event) {
    const start = this.#swipe;
    this.#swipe = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (dx < -SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) this.close();
  }
}

if (!customElements.get('menu-drawer')) customElements.define('menu-drawer', MenuDrawer);
