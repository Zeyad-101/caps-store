import { activeIndex } from '@theme/feature-strip-core';

customElements.define('reviews-row', class extends HTMLElement {
  connectedCallback() {
    const t = this.querySelector('.reviews__track');
    if (!t) return;
    const o = { signal: (this.ac = new AbortController()).signal };
    const [p, n] = this.querySelectorAll('.reviews__arrow');
    const sync = () => {
      this.f = 0;
      const x = Math.abs(t.scrollLeft);
      const max = t.scrollWidth - t.clientWidth;
      const i = activeIndex(x, [...t.children].map((li) => li.offsetLeft - t.firstElementChild.offsetLeft), max);
      // aria-disabled, not disabled: a focused arrow that reaches the end keeps focus (WCAG 2.4.3).
      if (p) {
        p.setAttribute('aria-disabled', String(x < 2));
        n.setAttribute('aria-disabled', String(x > max - 2));
      }
      this.querySelectorAll('.reviews__dot').forEach((d, k) => d.classList.toggle('is-active', i == k));
    };
    const queue = () => (this.f ||= requestAnimationFrame(sync));
    t.addEventListener('scroll', queue, o);
    // Read more only where the text is really cut (rechecked when the row resizes, e.g. on font load or breakpoints).
    (this.ro = new ResizeObserver(() => {
      for (const b of this.querySelectorAll('.review-card__more')) {
        const q = b.previousElementSibling;
        if (b.ariaExpanded != 'true') b.hidden = q.scrollHeight <= q.clientHeight + 1;
      }
      queue();
    })).observe(t);

    this.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      const d = b?.dataset;
      if (d?.dir && b.getAttribute('aria-disabled') == 'true') return;
      if (d?.dir) {
        const [a, z] = t.children;
        t.scrollBy({ left: d.dir * (z ? z.offsetLeft - a.offsetLeft : 0) });
      } else if (d?.more) {
        const open = b.ariaExpanded != 'true';
        b.ariaExpanded = open;
        b.previousElementSibling.classList.toggle('is-open', open);
        b.textContent = open ? d.less : d.more;
      }
    }, o);
  }

  disconnectedCallback() {
    this.ac?.abort();
    this.ro?.disconnect();
    cancelAnimationFrame(this.f);
  }
});
