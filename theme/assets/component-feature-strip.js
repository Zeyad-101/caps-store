import { activeIndex } from '@theme/feature-strip-core';

customElements.define('feature-strip-dots', class extends HTMLElement {
  connectedCallback() {
    const ul = this.querySelector('ul');
    ul.onscroll = () => this.f ||= requestAnimationFrame(() => {
      const i = activeIndex(ul.scrollLeft, [...ul.children].map((li, _, a) => li.offsetLeft - a[0].offsetLeft), ul.scrollWidth - ul.clientWidth);
      this.querySelectorAll('.feature-strip__dot').forEach((d, n) => d.classList.toggle('is-active', i == n));
      this.f = 0;
    });
    (this.ro = new ResizeObserver(() => ul.scrollWidth > ul.clientWidth ? ul.tabIndex = 0 : ul.removeAttribute('tabIndex'))).observe(ul);
  }

  disconnectedCallback() {
    this.ro.disconnect();
  }
});
