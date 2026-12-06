import { on } from '@theme/global';
import { wishlist } from '@theme/wishlist';

// Wishlist page: one card per saved handle, fetched through product-card-render (6 at a time). A card goes when its
// heart is turned off (wishlist:changed); with none left the empty state shows.
customElements.define('wishlist-page', class extends HTMLElement {
  async connectedCallback() {
    this.list = this.querySelector('[data-list]');
    this.off = on('wishlist:changed', ({ detail }) => this.prune(detail.handles));
    const root = window.Shopify?.routes?.root || '/';
    const handles = wishlist.list();
    for (let i = 0; i < handles.length; i += 6) {
      const batch = handles.slice(i, i + 6).map(async (h) => {
        try {
          const r = await fetch(`${root}products/${encodeURIComponent(h)}?section_id=product-card-render`);
          if (!r.ok) return null;
          const card = new DOMParser().parseFromString(await r.text(), 'text/html').querySelector('.product-card');
          if (!card) return null;
          const li = document.createElement('li');
          li.className = 'product-grid__item';
          li.dataset.handle = h;
          li.append(card);
          return li;
        } catch {
          return null;
        }
      });
      this.list.append(...(await Promise.all(batch)).filter(Boolean));
    }
    this.empty();
  }

  disconnectedCallback() {
    this.off?.();
  }

  prune(handles) {
    let gone = 0;
    for (const li of [...this.list.children]) if (!handles.includes(li.dataset.handle)) (li.remove(), gone++);
    if (gone) this.querySelector('[data-status]').textContent = this.querySelector('[data-status]').dataset.removed;
    this.empty();
  }

  empty() {
    this.querySelector('[data-empty]').hidden = this.list.children.length > 0;
  }
});
