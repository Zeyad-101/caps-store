import { nextIndex, shouldAutoplay, canPlayVideo, counterText } from '@theme/hero-core';

customElements.define('hero-slideshow', class extends HTMLElement {
  #held = new Set(['init']);
  #i = 0;

  connectedCallback() {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { saveData, effectiveType } = navigator.connection || {};
    const signal = (this.ac = new AbortController()).signal;
    const on = (el, type, fn) => el.addEventListener(type, fn, { signal });
    const hold = (reason, value) => {
      value ? this.#held.add(reason) : this.#held.delete(reason);
      this.#sync();
    };
    const editor = (selected) => ({ target }) => {
      const i = this.slides.indexOf(target);
      if (i >= 0) target.toggleAttribute('data-editor-selected', selected), selected && this.show(i);
    };
    const ready = () => (this.slides.forEach((slide) => (slide.hidden = false)), hold('init'));
    const idle = () => (window.requestIdleCallback ? requestIdleCallback(ready) : setTimeout(ready, 200));
    const pause = this.querySelector('.hero__pause');
    this.slides = [...this.querySelectorAll('[data-slide]')];
    this.dots = this.querySelectorAll('.hero__dot-button');
    this.counter = this.querySelector('.hero__counter');
    this.auto = shouldAutoplay({ slideCount: this.slides.length, autoplay: this.dataset.autoplay == 'true', reducedMotion });
    this.video = canPlayVideo({ reducedMotion, saveData, effectiveType });
    on(this, 'animationend', (e) => e.animationName == 'hero-tick' && this.show(nextIndex(this.#i, this.slides.length)));
    on(document, 'visibilitychange', () => hold('tab', document.hidden));
    on(document, 'shopify:block:select', editor(true));
    on(document, 'shopify:block:deselect', editor(false));
    this.dots.forEach((dot, i) => on(dot, 'click', () => this.show(i)));
    if (pause) on(pause, 'click', () => hold('user', (pause.ariaPressed = !this.#held.has('user'))));
    this.observer = new IntersectionObserver(([e]) => hold('view', e.intersectionRatio < 0.5), { threshold: 0.5 });
    this.observer.observe(this);
    document.readyState == 'complete' ? idle() : on(window, 'load', idle);
  }

  disconnectedCallback() {
    this.ac.abort();
    this.observer.disconnect();
  }

  show(i) {
    // Slides 2-3 stay hidden until idle; a dot clicked before that must still show its slide.
    if (this.slides[i]) this.slides[i].hidden = false;
    this.slides.forEach((slide, n) => {
      slide.classList.toggle('is-active', n == i);
      slide.classList.toggle('is-entering', n == i && i != this.#i);
      slide.inert = slide.ariaHidden = n != i;
      if (this.dots[n]) this.dots[n].ariaCurrent = n == i;
    });
    if (this.counter) this.counter.textContent = counterText(i, this.slides.length);
    this.#i = i;
    this.#sync();
  }

  #sync() {
    const go = !this.#held.size;
    this.classList.toggle('is-running', this.auto && go);
    for (const video of this.querySelectorAll('video')) {
      if (!go || !this.video || !video.closest('.is-active')) video.pause();
      else (video.src ||= video.dataset.src), video.play().then(() => video.classList.add('is-playing'), () => {});
    }
  }
});
