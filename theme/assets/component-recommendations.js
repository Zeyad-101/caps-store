import { cartApi, emit } from '@theme/global';
import { formatMoney } from '@theme/money-core';

// Product page rows below the fold: recommendations (fetched when near the screen), recently viewed (cards fetched
// through product-card-render) and complete the look (live total, one Cart API request for every checked item).
const html = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status);
  return new DOMParser().parseFromString(await r.text(), 'text/html');
};

// Rows start [hidden] (display: none) until they have content, and a display:none element never intersects: watch
// the always-rendered section wrapper instead. (Watching the row itself is why these rows never loaded before.)
const near = (el, fn) => {
  const target = el.closest('.shopify-section') || el.parentElement || el;
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    fn();
  }, { rootMargin: '400px' });
  io.observe(target);
};

if (!customElements.get('product-recommendations')) {
  // "You may also like": same-type products are rendered by Liquid; when there are fewer than data-limit, top the
  // row up from Shopify's related recommendations, skipping the current product and any card already shown.
  customElements.define('product-recommendations', class extends HTMLElement {
    connectedCallback() {
      if (!this.dataset.url) return;
      near(this, async () => {
        try {
          const list = this.querySelector('[data-list]');
          const limit = +this.dataset.limit || 4;
          const have = new Set([...list.children].map((li) => li.dataset.handle));
          const current = location.pathname.split('/products/')[1]?.split(/[/?#]/)[0];
          const doc = await html(this.dataset.url);
          for (const li of doc.querySelectorAll('[data-list] > li[data-handle]')) {
            if (list.children.length >= limit) break;
            const h = li.dataset.handle;
            if (have.has(h) || h == current) continue;
            have.add(h);
            list.append(li);
          }
          if (list.children.length) this.hidden = false;
        } catch {}
      });
    }
  });

  customElements.define('recently-viewed', class extends HTMLElement {
    connectedCallback() {
      let list = [];
      try {
        list = JSON.parse(localStorage.getItem('demo:recent') || '[]');
      } catch {}
      const handles = list.filter((h) => h != this.dataset.handle).slice(0, +this.dataset.limit || 8);
      if (!handles.length) return;
      near(this, async () => {
        const root = window.Shopify?.routes?.root || '/';
        const cards = await Promise.all(handles.map((h) => html(`${root}products/${encodeURIComponent(h)}?section_id=product-card-render`).then((d) => d.querySelector('.product-card'), () => null)));
        const items = cards.filter(Boolean).map((c) => {
          const li = document.createElement('li');
          li.append(c);
          return li;
        });
        if (!items.length) return;
        this.querySelector('[data-list]').append(...items);
        this.hidden = false;
      });
    }
  });

  customElements.define('complete-the-look', class extends HTMLElement {
    connectedCallback() {
      this.addEventListener('change', () => this.sync());
      this.addEventListener('click', (e) => e.target.closest('[data-look-add]') && this.add());
      this.sync();
      if (!this.dataset.url) return;
      near(this, async () => {
        try {
          const doc = await html(this.dataset.url);
          const items = [...doc.querySelectorAll('[data-look-items] > li:not(.look-item--current)')].slice(0, 2);
          if (!items.length) return;
          this.querySelector('[data-look-items]').append(...items);
          this.hidden = false;
          this.sync();
        } catch {}
      });
    }

    chosen() {
      return [...this.querySelectorAll('[data-look-item]')].filter((li) => li.querySelector('[data-look-check]')?.checked).map((li) => {
        const v = li.querySelector('[data-look-variant]');
        const opt = v.selectedOptions?.[0] || v;
        return { id: +v.value, price: +opt.dataset.price };
      });
    }

    sync() {
      const c = this.chosen();
      const b = this.querySelector('[data-look-add]');
      const d = b.dataset;
      this.querySelector('[data-look-total]').textContent = formatMoney(c.reduce((s, x) => s + x.price, 0));
      b.textContent = c.length == 2 ? d.labelTwo : c.length > 2 ? d.labelAll.replace('[count]', c.length) : d.labelOne;
      b.disabled = !c.length;
    }

    async add() {
      const b = this.querySelector('[data-look-add]');
      const err = this.querySelector('[data-look-error]');
      if (b.ariaBusy == 'true') return;
      b.ariaBusy = 'true';
      err.hidden = true;
      try {
        await cartApi.add(this.chosen().map(({ id }) => ({ id, quantity: 1 })));
        emit('cart:open');
      } catch (error) {
        if (error?.status) cartApi.update({}).catch(() => {});
        err.textContent = error?.description || b.dataset.error;
        err.hidden = false;
      } finally {
        b.ariaBusy = 'false';
      }
    }
  });
}
