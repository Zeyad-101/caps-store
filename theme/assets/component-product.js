import { on, emit, motion } from '@theme/global';
import { findVariant } from '@theme/ugc-core';
import { openModal, closeModal } from '@theme/modal-core';
import { formatMoney } from '@theme/money-core';
import { bindPhoneFields } from '@theme/phone-core';

// Product page modules. Every listener filters variant:change on its own section id.
const low = (s) => String(s ?? '').toLowerCase();

// <product-info>: the variants JSON for the section.
// Also: the notify-me dialog (opened by its button, or on load after the form posted or from a #notify link) and the
// bundle cards, which set the buy form's quantity.
customElements.define('product-info', class extends HTMLElement {
  get variants() {
    if (!this.v) {
      try {
        this.v = JSON.parse(this.querySelector('[data-variants]')?.textContent || '[]');
      } catch {
        this.v = [];
      }
    }
    return this.v;
  }

  connectedCallback() {
    // Recently viewed: newest first, 12 at most (sections/recently-viewed.liquid reads it).
    if (!this.closest('dialog')) try {
      const h = this.dataset.handle;
      const list = JSON.parse(localStorage.getItem('demo:recent') || '[]').filter((x) => x != h);
      localStorage.setItem('demo:recent', JSON.stringify([h, ...list].slice(0, 12)));
    } catch {}
    const notify = this.querySelector('.notify-dialog');
    // Back-in-stock phone: Arabic digits, spaces and dashes accepted, Western digits sent.
    if (notify) bindPhoneFields(notify);
    this.addEventListener('click', (e) => {
      const b = e.target.closest('[data-notify], .notify-dialog [data-close]');
      if (b) 'close' in b.dataset ? closeModal(notify) : openModal(notify, b);
    });
    this.addEventListener('change', (e) => {
      const q = e.target.closest('[data-bundles]') && e.target.value;
      if (!q) return;
      for (const i of document.querySelectorAll(`form[data-product-form="${this.dataset.sectionId}"] input[name="quantity"]`)) {
        i.value = q;
        i.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    const btn = this.querySelector('[data-notify]');
    if (notify && (notify.querySelector('[data-notify-result]') || (location.hash == '#notify' && btn && !btn.hidden))) openModal(notify, btn);
  }
});

// <product-gallery>: scroll-snap strip, thumbnails, counter, dots, arrows, lightbox and colour grouping.
customElements.define('product-gallery', class extends HTMLElement {
  connectedCallback() {
    const o = { signal: (this.ac = new AbortController()).signal };
    this.t = this.querySelector('.product-gallery__track');
    this.d = this.querySelector('.product-lightbox');
    this.i = 0;
    this.t.addEventListener('scroll', () => (this.f ||= requestAnimationFrame(() => this.sync())), o);
    this.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      const d = b?.dataset;
      if (!b) return;
      if (d.thumb) this.go(this.visible().indexOf(this.t.children[d.thumb]));
      else if (d.step) this.go(this.i + +d.step);
      else if (d.zoom) {
        const img = this.d.querySelector('img');
        img.src = d.zoom;
        img.alt = b.querySelector('img')?.alt || '';
        openModal(this.d, b);
      } else if ('close' in d) closeModal(this.d);
      else if ('external' in d) b.replaceWith(b.nextElementSibling.content.cloneNode(true));
    }, o);
    this.off = on('variant:change', ({ detail }) => {
      if (detail.sectionId == this.dataset.sectionId && detail.variant) this.show(detail.variant);
    });
    this.sync();
  }

  disconnectedCallback() {
    this.ac.abort();
    this.off?.();
  }

  visible() {
    return [...this.t.children].filter((s) => !s.hidden);
  }

  go(i, smooth = true) {
    const s = this.visible();
    const n = s.length;
    if (!n) return;
    const el = s[((i % n) + n) % n];
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.t.scrollTo({ left: el.offsetLeft, behavior: smooth && !reduce ? 'smooth' : 'instant' });
  }

  sync() {
    this.f = 0;
    const s = this.visible();
    const w = this.t.clientWidth || 1;
    this.i = Math.min(s.length - 1, Math.round(Math.abs(this.t.scrollLeft) / w));
    const cur = s[this.i];
    const id = cur?.dataset.mediaId;
    const set = (sel, v) => this.querySelector(sel) && (this.querySelector(sel).textContent = v);
    set('[data-counter]', this.i + 1);
    set('[data-counter-total]', s.length);
    for (const li of this.querySelectorAll('.product-gallery__thumbs li')) {
      const b = li.firstElementChild;
      if (li.dataset.mediaId == id) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
    const dots = this.querySelectorAll('.product-gallery__dot');
    [...this.t.children].forEach((slide, k) => {
      if (!dots[k]) return;
      dots[k].hidden = slide.hidden;
      dots[k].classList.toggle('is-active', slide == cur);
    });
    // A video scrolled away stops.
    for (const v of this.t.querySelectorAll('video')) if (!cur?.contains(v)) v.pause();
  }

  show(variant) {
    if (this.hasAttribute('data-group-color')) {
      const opts = new Set();
      for (const v of this.closest('product-info')?.variants || []) v.options.forEach((x) => opts.add(low(x)));
      const mine = variant.options.map(low);
      for (const el of this.querySelectorAll('[data-alt]')) {
        const a = el.dataset.alt;
        el.hidden = !!a && opts.has(a) && !mine.includes(a);
      }
    }
    const s = this.visible();
    const k = s.findIndex((x) => x.dataset.mediaId == variant.featured_media_id);
    this.go(k < 0 ? 0 : k, false);
    this.sync();
  }
});

// Section-level updates from the variants JSON. sectionOf finds the <product-info> a variant:change belongs to.
const sectionOf = (id) => document.getElementById(`ProductInfo-${id}`);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

// Price: current, struck compare-at and the Save chip (amount or percent), rebuilt like snippets/product-price.liquid.
function renderPrice(box, v) {
  const d = box.dataset;
  const sale = v.compare_at_price > v.price;
  const cur = el('span', 'product-price__current');
  if (sale) cur.append(el('span', 'visually-hidden', `${d.saleLabel} `));
  cur.append(formatMoney(v.price));
  const parts = [cur];
  if (sale) {
    const cmp = el('s', 'product-price__compare');
    cmp.append(el('span', 'visually-hidden', `${d.regularLabel} `), formatMoney(v.compare_at_price));
    const off = v.compare_at_price - v.price;
    const amount = d.saveFormat == 'percent' ? `${Math.round((off * 100) / v.compare_at_price)}%` : formatMoney(off);
    parts.push(cmp, el('span', 'product-price__save', d.saveLabel.replace('[amount]', amount)));
  }
  box.replaceChildren(...parts);
  // The new price slides in and the Save chip pops.
  motion(box, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
  motion(box.querySelector('.product-price__save'), [{ transform: 'scale(.6)' }, { transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
}

on('variant:change', ({ detail: { sectionId, variant } }) => {
  const sec = sectionOf(sectionId);
  if (!sec || !variant) return;
  sec.querySelectorAll('[data-product-price]').forEach((b) => renderPrice(b, variant));
});

// <variant-picker>: one radio group per option. On change it finds the variant (null when the combination does not
// exist), marks values with no available variant (kept selectable), updates ?variant=, the hidden id inputs of
// form[data-product-form] and emits variant:change. The size guide button opens its dialog.
customElements.define('variant-picker', class extends HTMLElement {
  connectedCallback() {
    this.addEventListener('change', () => this.update());
    this.addEventListener('click', (e) => {
      const b = e.target.closest('[data-size-guide], [data-close]');
      if (!b) return;
      const d = b.closest('dialog') || this.querySelector('.size-guide');
      'close' in b.dataset ? closeModal(d) : openModal(d, b);
    });
  }

  update() {
    const id = this.dataset.sectionId;
    const all = this.closest('product-info')?.variants || [];
    const groups = [...this.querySelectorAll('fieldset')];
    const sel = groups.map((g) => g.querySelector('input:checked')?.value ?? null);
    const variant = findVariant(all, sel);
    groups.forEach((g, k) => {
      g.querySelector('[data-selected]').textContent = sel[k] ?? '';
      for (const i of g.querySelectorAll('input')) {
        const want = sel.map((x, n) => (n == k ? i.value : x));
        const off = !all.some((v) => v.available && want.every((o, n) => v.options[n] === o));
        i.nextElementSibling.classList.toggle('is-unavailable', off);
        // Screen readers hear "sold out" too, not just the strike-through.
        const note = i.nextElementSibling.querySelector('[data-unavailable-text]');
        if (note) note.hidden = !off;
      }
    });
    if (variant && !this.closest('dialog')) {
      const u = new URL(location.href);
      u.searchParams.set('variant', variant.id);
      history.replaceState(history.state, '', u);
    }
    for (const i of document.querySelectorAll(`form[data-product-form="${id}"] input[name="id"]`)) i.value = variant?.id ?? '';
    emit('variant:change', { sectionId: id, variant });
  }
});

// Stock line ("Only N left"), the notify button and the back-in-stock request body.
function renderStock(box, v) {
  const d = box.dataset;
  const qty = v?.inventory_quantity ?? 0;
  const low = !!v?.available && v.inventory_management == 'shopify' && qty > 0 && qty <= +d.threshold;
  box.querySelector('[data-low]').hidden = !low;
  if (low) box.querySelector('[data-low-text]').textContent = qty == 1 ? d.lowOne : d.lowOther.replace('[count]', qty);
  const notifyBtn = box.querySelector('[data-notify]');
  if (notifyBtn) notifyBtn.hidden = !!v?.available;
  const body = box.querySelector('[data-notify-body]');
  if (body && v) body.value = body.dataset.notifyBody.replace('[variant]', v.title).replace('[url]', body.dataset.notifyBase + v.id);
}

// Bundle cards: totals from the variant price, floored like the Liquid integer maths.
function renderBundles(set, v) {
  for (const card of set.querySelectorAll('[data-qty]')) {
    const n = +card.dataset.qty;
    const total = v.price * n;
    const sum = Math.floor((total * (100 - +card.dataset.pct)) / 100);
    card.querySelector('[data-total]').textContent = formatMoney(sum);
    const cmp = card.querySelector('[data-compare]');
    if (cmp) cmp.textContent = formatMoney(total);
    const each = card.querySelector('[data-each]');
    each.textContent = each.dataset.label.replace('[price]', formatMoney(Math.floor(sum / n)));
  }
}

on('variant:change', ({ detail: { sectionId, variant } }) => {
  const sec = sectionOf(sectionId);
  if (!sec) return;
  sec.querySelectorAll('[data-product-stock]').forEach((b) => renderStock(b, variant));
  if (variant) sec.querySelectorAll('[data-bundles]').forEach((b) => renderBundles(b, variant));
});

// Buy area: the Add to cart label (line total, less the bundle discount for 2 or 3 pieces), the sold-out and
// unavailable states, Buy it now and the sticky bar's button.
const current = (sec) => sec.current ?? sec.variants.find((v) => v.id == sec.querySelector('form[data-product-form] [name="id"]')?.value);

function renderBuy(sec, v) {
  const btn = sec.querySelector('[data-add]');
  if (!btn) return;
  const d = btn.dataset;
  const qty = Math.max(1, +sec.querySelector('form[data-product-form] [name="quantity"]')?.value || 1);
  btn.disabled = !v?.available;
  if (!v) btn.textContent = d.labelNa;
  else if (!v.available) btn.textContent = d.labelSold;
  else {
    const pct = +(sec.querySelector(`[data-bundles] [data-qty="${qty}"]`)?.dataset.pct || 0);
    btn.textContent = d.labelTotal.replace('[total]', formatMoney(Math.floor((v.price * qty * (100 - pct)) / 100)));
  }
  const dyn = sec.querySelector('[data-dynamic]');
  if (dyn) dyn.hidden = !v?.available;
  const sticky = sec.querySelector('[data-sticky-add]');
  if (sticky) sticky.disabled = !v?.available;
}

on('variant:change', ({ detail: { sectionId, variant } }) => {
  const sec = sectionOf(sectionId);
  if (!sec) return;
  sec.current = variant;
  renderBuy(sec, variant);
});

document.addEventListener('click', (e) => {
  const step = e.target.closest('[data-qty-step]');
  if (step) {
    const i = step.parentNode.querySelector('input');
    i.value = Math.min(+i.max || 99, Math.max(1, (+i.value || 1) + +step.dataset.qtyStep));
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (e.target.closest('[data-sticky-add]')) e.target.closest('product-info')?.querySelector('form[data-product-form]')?.requestSubmit();
});

document.addEventListener('input', (e) => {
  const sec = e.target.name == 'quantity' && e.target.closest('product-info');
  if (!sec) return;
  for (const r of sec.querySelectorAll('[data-bundles] input')) r.checked = +r.value == +e.target.value;
  renderBuy(sec, current(sec));
});

// Phones: the sticky bar shows once the main button has scrolled up out of view; it lifts the WhatsApp button.
for (const bar of document.querySelectorAll('[data-sticky-atc]')) {
  const main = bar.closest('product-info')?.querySelector('[data-add]');
  const phone = matchMedia('(max-width: 1023px)');
  if (!main) continue;
  let past = false;
  const apply = () => {
    const show = phone.matches && past;
    bar.classList.toggle('is-visible', show);
    const h = show ? `${bar.offsetHeight}px` : '';
    document.documentElement.style.setProperty('--sticky-atc-offset', h || '0px');
    document.body.style.paddingBlockEnd = h;
  };
  new IntersectionObserver(([e]) => {
    past = !e.isIntersecting && e.boundingClientRect.top < 0;
    apply();
  }).observe(main);
  // Rotating or resizing to a computer width hides the bar at once; the bar's own height changes re-measure.
  phone.addEventListener('change', apply);
  if ('ResizeObserver' in window) new ResizeObserver(() => bar.classList.contains('is-visible') && apply()).observe(bar);
}

// Share: copy the link (announced in a live region) and the system share sheet where the browser has one.
for (const box of document.querySelectorAll('[data-share]')) {
  const native = box.querySelector('[data-native-share]');
  if (native && navigator.share) native.hidden = false;
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    try {
      if (d.copy) {
        await navigator.clipboard.writeText(d.copy);
        box.querySelector('[data-share-status]').textContent = d.copied;
      } else if ('nativeShare' in d) await navigator.share({ title: d.title, url: d.url });
    } catch {}
  });
}
