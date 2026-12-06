import { debounce } from '@theme/global';
import { openModal, closeModal } from '@theme/modal-core';
import { fetchSection, swapSection, nextSwapSignal } from '@theme/collection';

// Parts of the section refreshed after a filter or sort change; the drawer's own inputs are left alone so focus and
// open groups stay put.
const LIVE = ['[data-facets-results]', '[data-facets-count]', '[data-facets-chips]', '[data-facets-badge]', '[data-facets-applied]', '[data-facets-submit]', '[data-count-label]'];

customElements.define('facets-form', class extends HTMLElement {
  connectedCallback() {
    const o = { signal: (this.ac = new AbortController()).signal };
    const f = (this.f = this.querySelector('form'));
    this.d = this.querySelector('dialog');
    this.later = debounce(() => this.apply(), 300);
    f.addEventListener('change', (e) => (e.target.name == 'sort_by' ? this.apply() : this.later()), o);
    f.addEventListener('input', (e) => e.target.type == 'number' && this.later(), o);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      closeModal(this.d);
      this.apply();
    }, o);
    this.addEventListener('click', (e) => {
      const t = e.target.closest('[data-facets-open], [data-facets-close], [data-facets-clear], a[data-facets-link]');
      const d = t?.dataset;
      if (!t) return;
      if ('facetsOpen' in d) openModal(this.d, t);
      else if ('facetsClose' in d) closeModal(this.d);
      else if ('facetsClear' in d) {
        for (const i of this.d.querySelectorAll('input')) i.type == 'checkbox' ? (i.checked = false) : (i.value = '');
        this.apply();
      } else if (!(e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) {
        e.preventDefault();
        closeModal(this.d);
        swapSection(t.href, true);
      }
    }, o);
  }

  disconnectedCallback() {
    this.ac.abort();
  }

  url() {
    const p = new URLSearchParams();
    for (const [k, v] of new FormData(this.f)) if (v !== '') p.append(k, v);
    return `${this.f.getAttribute('action')}?${p}`;
  }

  async apply() {
    const signal = nextSwapSignal();
    const url = this.url();
    const sec = this.closest('[data-section-id][id]');
    const grid = sec.querySelector('#ProductGridContainer');
    grid.setAttribute('aria-busy', 'true');
    try {
      const doc = await fetchSection(url, this.dataset.sectionId, signal);
      for (const s of LIVE) {
        const from = doc.querySelectorAll(s);
        sec.querySelectorAll(s).forEach((el, i) => {
          const n = from[i];
          if (!n) return;
          // A live region announces only when its own text changes: update it in place, never replace it.
          if (el.hasAttribute('aria-live')) {
            el.textContent = n.textContent;
            el.hidden = n.hidden;
            return;
          }
          if (!el.contains(document.activeElement)) return el.replaceWith(n);
          el.innerHTML = n.innerHTML;
          el.hidden = n.hidden;
        });
      }
      // The drawer's own inputs stay in place (focus, open groups), so copy each value's new state: a value with no
      // matches is disabled, one that has matches again is enabled, and the counts follow.
      for (const input of this.f.querySelectorAll('input[type="checkbox"][id]')) {
        const fresh = doc.getElementById(input.id);
        if (!fresh) continue;
        input.disabled = fresh.disabled;
        const count = input.labels?.[0]?.querySelector('.facets__value-count');
        const freshCount = fresh.labels?.[0]?.querySelector('.facets__value-count') ?? doc.querySelector(`label[for="${CSS.escape(input.id)}"] .facets__value-count`);
        if (count && freshCount) count.textContent = freshCount.textContent;
      }
      history.pushState({ collection: 1 }, '', url);
    } catch (e) {
      if (e.name != 'AbortError') location.assign(url);
    } finally {
      if (!signal.aborted) grid.removeAttribute('aria-busy');
    }
  }
});
