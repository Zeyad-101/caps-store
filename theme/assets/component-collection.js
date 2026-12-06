// Collection and search pages: <load-more> appends the next page in place.
const sectionUrl = (url, id) => {
  const u = new URL(url, location.href);
  u.searchParams.set('section_id', id);
  return u;
};

// Section requests give up after 15 s (same as cart requests) so a stalled connection falls back to a page load.
const SECTION_TIMEOUT = 15000;
const withTimeout = (signal) => {
  const t = AbortSignal.timeout?.(SECTION_TIMEOUT);
  if (!signal) return t;
  return t && AbortSignal.any ? AbortSignal.any([signal, t]) : signal;
};

// One controller for every whole-section swap (tabs, chips, filters, Back/Forward): a new request aborts the one in
// flight, so the last click always wins and the grid never disagrees with the address bar.
let swapCtl;
export const nextSwapSignal = () => {
  swapCtl?.abort();
  return (swapCtl = new AbortController()).signal;
};

export const fetchSection = async (url, id, signal) => {
  const r = await fetch(sectionUrl(url, id), { signal: withTimeout(signal) });
  if (!r.ok) throw new Error(r.status);
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
  // DOMParser parses with scripting off, so <noscript> fallbacks would become live once inserted: drop them.
  doc.querySelectorAll('noscript').forEach((n) => n.remove());
  return doc;
};

// A real link to ?page=N+1; with JavaScript it fetches that page's section and appends its cards. On failure it
// falls back to the link.
customElements.define('load-more', class extends HTMLElement {
  connectedCallback() {
    this.a = this.querySelector('a');
    this.a?.addEventListener('click', (e) => {
      e.preventDefault();
      this.load();
    }, { signal: (this.ac = new AbortController()).signal });
  }

  disconnectedCallback() {
    this.ac?.abort();
  }

  async load() {
    const a = this.a;
    if (a.ariaBusy == 'true') return;
    const label = a.textContent;
    const url = this.dataset.nextUrl;
    a.ariaBusy = 'true';
    a.textContent = a.dataset.loading;
    try {
      const doc = await fetchSection(url, this.dataset.sectionId, this.ac.signal);
      // A filter or tab swap may have replaced the grid (and this element) while the page was loading.
      if (!this.isConnected) return;
      const root = this.closest('#ProductGridContainer');
      const items = doc.querySelectorAll('#ProductGridContainer .product-grid > li');
      root.querySelector('.product-grid').append(...items);
      for (const s of ['[data-count]', '.collection-more__fill']) {
        const from = doc.querySelector(s);
        const to = root.querySelector(s);
        if (!from || !to) continue;
        // [data-count] is the polite live region: change its text so "Showing N of M" is announced.
        if (to.hasAttribute('aria-live')) to.textContent = from.textContent;
        else to.replaceWith(from);
      }
      items[0]?.querySelector('.product-card__link, a:not([tabindex="-1"])')?.focus();
      const next = doc.querySelector('load-more');
      if (!next) return this.remove();
      this.dataset.nextUrl = a.href = next.dataset.nextUrl;
    } catch (e) {
      if (e?.name == 'AbortError' || !this.isConnected) return;
      location.assign(url);
    } finally {
      a.ariaBusy = 'false';
      a.textContent = label;
    }
  }
});

// Type tabs and (from facets) filters: swap the whole section in place and keep the address in step. Back and
// forward re-fetch the section for the restored address. Any failure falls back to a normal page load.
const root = () => document.querySelector('[id^="CollectionSection-"], [id^="SearchSection-"]');

export async function swapSection(url, push) {
  const sec = root();
  if (!sec) return location.assign(url);
  const grid = sec.querySelector('#ProductGridContainer');
  grid?.setAttribute('aria-busy', 'true');
  const signal = nextSwapSignal();
  try {
    const fresh = (await fetchSection(url, sec.dataset.sectionId, signal)).getElementById(sec.id);
    if (!fresh) throw new Error('section');
    if (push) history.pushState({ collection: 1 }, '', url);
    sec.querySelectorAll('dialog[open]').forEach((d) => d.close());
    sec.replaceChildren(...fresh.childNodes);
    // The control that was focused (a chip, "Clear all") is gone: move focus to the result count so keyboard and
    // screen-reader users stay on the results and hear the new total. Callers that focus something else (tabs) win.
    if (!sec.contains(document.activeElement) || document.activeElement == document.body) {
      const count = sec.querySelector('[data-facets-count], [data-count]') || sec.querySelector('h1');
      if (count) {
        count.tabIndex = -1;
        count.focus({ preventScroll: true });
      }
    }
    // The response has no <title>: keep the store suffix and swap in the new page heading.
    const h = sec.querySelector('h1')?.textContent.trim();
    if (h) document.title = [h, ...document.title.split(' – ').slice(1)].join(' – ');
    return sec;
  } catch (e) {
    if (e?.name != 'AbortError') location.assign(url);
  } finally {
    if (!signal.aborted) grid?.removeAttribute('aria-busy');
  }
}

customElements.define('collection-tabs', class extends HTMLElement {
  connectedCallback() {
    this.addEventListener('click', async (e) => {
      const a = e.target.closest('a[href]');
      if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (a.ariaCurrent == 'page') return;
      const href = new URL(a.href).pathname;
      const sec = await swapSection(a.href, true);
      sec?.querySelector(`collection-tabs a[href="${href}"]`)?.focus();
    });
  }
});

if (root()) {
  history.replaceState({ collection: 1 }, '');
  addEventListener('popstate', (e) => e.state?.collection && swapSection(location.href));
}
