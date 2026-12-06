import { debounce } from '@theme/global';
// The countdown helpers are only fetched when a countdown is on the page (the marquee never needs them).
let countdownCore;
const loadCountdownCore = () => (countdownCore ||= import('@theme/countdown-core'));

const MAX_COPIES = 12;
const ROTATE_MS = 4000;

/**
 * Scrolling announcement marquee. Liquid renders the track twice (second copy aria-hidden);
 * this element repeats the messages until a track fills the bar, then sets --marquee-duration
 * from the track width and data-speed (px/s). Under prefers-reduced-motion it rotates one
 * message at a time instead. The pause button (WCAG 2.2.2) stops both the scroll and the rotation until pressed again.
 */
class MarqueeBar extends HTMLElement {
  #first = null;
  #second = null;
  #originals = [];
  #reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  #rotation = null;
  #held = false;
  #paused = false;
  #pauseButton = null;
  #onPause = () => {
    this.#paused = !this.#paused;
    this.toggleAttribute('data-paused', this.#paused);
    this.#pauseButton?.setAttribute('aria-pressed', String(this.#paused));
  };
  #observer = null;
  #relayout = debounce(() => this.#fillIfNeeded(), 150);
  #onMotionChange = () => this.#layout();
  #hold = () => {
    this.#held = true;
  };
  #release = () => {
    this.#held = false;
  };

  connectedCallback() {
    const tracks = this.querySelectorAll('.announcement__track');
    this.#first = tracks[0] ?? null;
    this.#second = tracks[1] ?? null;
    if (!this.#first || !this.#second) return;
    this.#originals = [...this.#first.children];

    this.#reduced.addEventListener('change', this.#onMotionChange);
    this.addEventListener('pointerenter', this.#hold);
    this.addEventListener('pointerleave', this.#release);
    this.addEventListener('focusin', this.#hold);
    this.addEventListener('focusout', this.#release);
    this.#pauseButton = this.querySelector('[data-marquee-pause]');
    this.#pauseButton?.addEventListener('click', this.#onPause);

    document.fonts.ready.then(() => {
      if (!this.isConnected) return;
      this.#layout();
      this.#observer = new ResizeObserver(this.#relayout);
      this.#observer.observe(this);
    });
  }

  disconnectedCallback() {
    this.#reduced.removeEventListener('change', this.#onMotionChange);
    this.removeEventListener('pointerenter', this.#hold);
    this.removeEventListener('pointerleave', this.#release);
    this.removeEventListener('focusin', this.#hold);
    this.removeEventListener('focusout', this.#release);
    this.#pauseButton?.removeEventListener('click', this.#onPause);
    this.#observer?.disconnect();
    this.#stopRotation();
  }

  /** Returns an aria-hidden, untabbable copy of a message item. */
  #hiddenClone(item) {
    const clone = item.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    clone.removeAttribute('data-shopify-editor-block');
    for (const link of clone.querySelectorAll('a')) link.tabIndex = -1;
    return clone;
  }

  #layout() {
    this.#stopRotation();
    this.#first.replaceChildren(...this.#originals);

    if (this.#reduced.matches) {
      this.#second.replaceChildren();
      this.#startRotation();
      return;
    }

    delete this.dataset.rotating;
    for (const item of this.#originals) item.classList.remove('is-active');

    let copies = 1;
    const barWidth = this.clientWidth;
    while (this.#first.getBoundingClientRect().width < barWidth && copies < MAX_COPIES) {
      this.#first.append(...this.#originals.map((item) => this.#hiddenClone(item)));
      copies += 1;
    }
    this.#second.replaceChildren(...[...this.#first.children].map((item) => this.#hiddenClone(item)));

    const speed = Number(this.dataset.speed) || 40;
    const width = this.#first.getBoundingClientRect().width;
    if (width > 0) this.style.setProperty('--marquee-duration', `${(width / speed).toFixed(2)}s`);
  }

  /** Re-fills only when the bar grew wider than the repeated track. */
  #fillIfNeeded() {
    if (this.#reduced.matches) return;
    if (this.#first.getBoundingClientRect().width < this.clientWidth) this.#layout();
  }

  #startRotation() {
    this.dataset.rotating = '';
    let index = 0;
    for (const [i, item] of this.#originals.entries()) item.classList.toggle('is-active', i === index);
    if (this.#originals.length < 2) return;
    this.#rotation = setInterval(() => {
      if (this.#held || this.#paused || document.hidden) return;
      this.#originals[index].classList.remove('is-active');
      index = (index + 1) % this.#originals.length;
      this.#originals[index].classList.add('is-active');
    }, ROTATE_MS);
  }

  #stopRotation() {
    clearInterval(this.#rotation);
    this.#rotation = null;
  }
}

/**
 * Sale countdown. Liquid renders the initial digits; this element keeps them current, ticking on
 * the second boundary, and refreshes the timer's aria-label once a minute. At zero it either hides
 * the whole section or swaps itself for the marquee kept in the sibling <template data-marquee>.
 */
class CountdownTimer extends HTMLElement {
  #end = NaN;
  #timeout = null;
  #labelKey = '';
  #timer = null;
  #digits = {};
  #onVisibility = () => {
    if (document.hidden) return;
    clearTimeout(this.#timeout);
    this.#tick();
  };

  #core = null;

  connectedCallback() {
    this.#timer = this.querySelector('[role="timer"]');
    for (const el of this.querySelectorAll('[data-unit]')) this.#digits[el.dataset.unit] = el;
    loadCountdownCore().then((core) => {
      if (!this.isConnected) return;
      this.#core = core;
      this.#end = core.parseCairoDateTime(this.dataset.end ?? '');
      document.addEventListener('visibilitychange', this.#onVisibility);
      this.#tick();
    });
  }

  disconnectedCallback() {
    clearTimeout(this.#timeout);
    document.removeEventListener('visibilitychange', this.#onVisibility);
  }

  #tick = () => {
    const remaining = this.#end - Date.now();
    if (Number.isNaN(remaining) || remaining <= 0) {
      this.#expire();
      return;
    }

    const parts = this.#core.remainingParts(remaining);
    for (const [unit, el] of Object.entries(this.#digits)) {
      const text = String(parts[unit]).padStart(2, '0');
      if (el.textContent !== text) el.textContent = text;
    }

    const key = `${parts.days}:${parts.hours}:${parts.minutes}`;
    if (key !== this.#labelKey && this.#timer) {
      this.#labelKey = key;
      this.#timer.setAttribute('aria-label', this.#core.fillTemplate(this.dataset.ariaTemplate ?? '', parts));
    }

    // Land just after the next whole-second boundary of the remaining time.
    this.#timeout = setTimeout(this.#tick, (remaining % 1000) + 10);
  };

  #expire() {
    clearTimeout(this.#timeout);
    const section = this.closest('.shopify-section');
    const template = this.parentElement?.querySelector(':scope > template[data-marquee]');
    if (this.dataset.hideAfterEnd === 'true' || !template) {
      (section ?? this).hidden = true;
      return;
    }
    this.replaceWith(template.content.cloneNode(true));
    template.remove();
  }
}

if (!customElements.get('marquee-bar')) customElements.define('marquee-bar', MarqueeBar);
if (!customElements.get('countdown-timer')) customElements.define('countdown-timer', CountdownTimer);
