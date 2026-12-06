import { canPlayVideo, nextIndex } from '@theme/hero-core';
import { middleIndex } from '@theme/ugc-core';

// <ugc-feed>: the customer-video slider (sections/ugc-videos.liquid).
// It opens on the middle card, centred in the track, and starts playing there.
// One video plays at a time, muted, for PLAY_MS; then the slider moves to the next card and plays it, forever.
// Runs only while the row is on screen, the tab is visible, nobody is dragging, the pause button is off and no card
// has sound. Tapping a card or its mute button gives that card sound (auto-advance holds until it ends or is muted).
// Reduced motion / Save-Data / 2G: no autoplay and no auto-advance; a tap still plays that card with sound.
const PLAY_MS = 2000;

customElements.define('ugc-feed', class extends HTMLElement {
  connectedCallback() {
    const o = { signal: (this.ac = new AbortController()).signal };
    this.track = this.querySelector('.ugc__track');
    this.cards = [...this.querySelectorAll('.ugc-card[data-index]')];
    this.dots = [...this.querySelectorAll('.ugc__dot')];
    this.pauseBtn = this.querySelector('[data-ugc-pause]');
    if (!this.track || !this.cards.length) return;

    const { saveData, effectiveType } = navigator.connection || {};
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.auto = canPlayVideo({ reducedMotion: reduced, saveData, effectiveType }) && this.cards.length > 1;
    this.smooth = reduced ? 'auto' : 'smooth';
    this.wide = matchMedia('(min-width: 750px)');
    this.i = 0;
    this.sound = -1;
    this.onScreen = false;
    this.near = false;
    if (!this.auto && this.pauseBtn) this.pauseBtn.hidden = true;

    // Load videos only once the row is close to the screen; play only while it is really on screen.
    this.io = new IntersectionObserver(([e]) => {
      this.near ||= e.isIntersecting;
      this.onScreen = e.intersectionRatio >= 0.35;
      this.run();
    }, { rootMargin: '300px 0px', threshold: [0, 0.35] });
    this.io.observe(this);
    document.addEventListener('visibilitychange', () => this.run(), o);

    for (const v of this.querySelectorAll('.ugc-card__video')) {
      v.addEventListener('playing', () => v.closest('.ugc-card').classList.add('is-live'), o);
      v.addEventListener('ended', () => {
        // A card with sound plays to its end, then the slider carries on, muted, from the next card.
        if (this.sound != +v.closest('.ugc-card').dataset.index) return;
        this.setSound(-1, false);
        delete v.dataset.started;
        if (this.auto) this.go(nextIndex(this.i, this.cards.length));
        else this.run();
      }, o);
    }

    this.addEventListener('click', (e) => {
      const t = e.target.closest('[data-ugc-tap], [data-ugc-sound], [data-ugc-step], [data-dot], [data-ugc-pause]');
      if (!t) return;
      if ('ugcPause' in t.dataset) {
        this.paused = !this.paused;
        t.setAttribute('aria-pressed', String(this.paused));
        return this.run();
      }
      if ('ugcStep' in t.dataset) return this.go(nextIndex(this.i, this.cards.length, +t.dataset.ugcStep));
      if ('dot' in t.dataset) return this.go(+t.dataset.dot);
      const index = +t.closest('.ugc-card').dataset.index;
      this.setSound(this.sound == index ? -1 : index);
    }, o);

    // Swipe / scroll: the card nearest the snap point becomes the active one once scrolling settles.
    let settle;
    this.track.addEventListener('scroll', () => {
      clearTimeout(settle);
      settle = setTimeout(() => {
        if (this.programmatic) return (this.programmatic = false);
        const i = this.nearest();
        if (i != this.i) {
          if (this.sound >= 0 && this.sound != i) this.setSound(-1, false);
          this.activate(i);
        }
      }, 140);
    }, { passive: true, signal: o.signal });

    // Desktop drag with a mouse (touch and trackpads scroll natively).
    this.track.addEventListener('pointerdown', (e) => {
      if (e.pointerType != 'mouse' || e.button) return;
      const x0 = e.clientX;
      const s0 = this.track.scrollLeft;
      let moved = false;
      const move = (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) < 6) return;
        moved = true;
        this.dragging = true;
        this.track.classList.add('is-dragging');
        this.track.scrollLeft = s0 - (ev.clientX - x0);
      };
      const up = () => {
        removeEventListener('pointermove', move);
        this.track.classList.remove('is-dragging');
        this.dragging = false;
        if (moved) {
          this.track.addEventListener('click', (c) => c.stopPropagation(), { capture: true, once: true });
          this.go(this.nearest());
        }
      };
      addEventListener('pointermove', move, o);
      addEventListener('pointerup', up, { once: true, signal: o.signal });
    }, o);

    // Start on the middle card, centred in the track (instantly: no slide on load).
    this.go(middleIndex(this.cards.length), { behavior: 'auto', center: true });
  }

  disconnectedCallback() {
    this.ac?.abort();
    this.io?.disconnect();
    clearTimeout(this.timer);
  }

  /** Index of the card closest to the snap point (centre on phones, start edge from 750px). */
  nearest() {
    const t = this.track;
    const box = t.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(t).paddingInlineStart) || 0;
    const anchor = this.wide.matches ? box.left + pad : box.left + box.width / 2;
    let best = 0;
    let dist = Infinity;
    this.cards.forEach((c, i) => {
      const r = c.getBoundingClientRect();
      const d = Math.abs((this.wide.matches ? r.left : r.left + r.width / 2) - anchor);
      if (d < dist) (dist = d), (best = i);
    });
    return best;
  }

  /**
   * Scrolls card i to the snap point and makes it the active card. `center` centres it at every width (the first
   * card on load; from 750px the start-edge snap then settles on the nearest card start).
   */
  go(i, { behavior = this.smooth, center = false } = {}) {
    if (this.sound >= 0 && this.sound != i) this.setSound(-1, false);
    const t = this.track;
    const c = this.cards[i];
    const pad = parseFloat(getComputedStyle(t).paddingInlineStart) || 0;
    const left = this.wide.matches && !center ? c.offsetLeft - pad : c.offsetLeft - (t.clientWidth - c.offsetWidth) / 2;
    const target = Math.min(Math.max(0, left), t.scrollWidth - t.clientWidth);
    this.programmatic = Math.abs(t.scrollLeft - target) > 1;
    t.scrollTo({ left: target, behavior });
    this.activate(i);
  }

  activate(i) {
    this.i = i;
    this.dots.forEach((d, k) => {
      d.classList.toggle('is-active', k == i);
      if (k == i) d.setAttribute('aria-current', 'true');
      else d.removeAttribute('aria-current');
    });
    this.run();
  }

  /** Gives card i sound (-1: all muted). With sound the card plays from where it is, and auto-advance holds. */
  setSound(i, resume = true) {
    this.sound = i;
    this.cards.forEach((c, k) => {
      const v = c.querySelector('video');
      const b = c.querySelector('[data-ugc-sound]');
      if (v) v.muted = k != i;
      b?.setAttribute('aria-pressed', String(k == i));
    });
    if (i >= 0 && i != this.i) return this.go(i);
    if (resume) this.run();
  }

  load(v) {
    if (v && !v.src && v.dataset.src) {
      v.preload = 'auto';
      v.src = v.dataset.src;
    }
  }

  /** Plays the right video for the current state and schedules the next step. */
  run() {
    clearTimeout(this.timer);
    const active = this.cards[this.i]?.querySelector('video');
    const withSound = this.sound == this.i;
    const live = this.near && this.onScreen && !document.hidden && !this.paused && !this.dragging;

    this.cards.forEach((c, k) => {
      const v = c.querySelector('video');
      if (v && k != this.i) {
        v.pause();
        delete v.dataset.started;
      }
    });
    if (!active) return this.schedule(live);

    if (live && (this.auto || withSound)) {
      this.load(active);
      // Warm the next card so the hand-over is instant.
      if (this.auto) this.load(this.cards[nextIndex(this.i, this.cards.length)]?.querySelector('video'));
      // A card starts from the beginning each time it becomes active; turning its sound on continues where it is.
      if (!active.dataset.started) {
        active.currentTime = 0;
        active.dataset.started = '1';
      }
      active.play().catch(() => {});
    } else {
      active.pause();
    }
    this.schedule(live);
  }

  schedule(live) {
    if (!live || !this.auto || this.sound >= 0) return;
    this.timer = setTimeout(() => {
      const v = this.cards[this.i]?.querySelector('video');
      if (v) {
        v.pause();
        v.currentTime = 0;
        delete v.dataset.started;
      }
      this.go(nextIndex(this.i, this.cards.length));
    }, PLAY_MS);
  }
});
