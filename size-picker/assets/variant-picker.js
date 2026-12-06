// <variant-picker>: one radio group per option. Finds the chosen variant, marks sold-out values (still selectable),
// keeps the product form's hidden id in step, emits variant:change and opens the size guide dialog.
(() => {
  if (customElements.get('variant-picker')) return;

  customElements.define('variant-picker', class extends HTMLElement {
    connectedCallback() {
      this.variants = JSON.parse(this.querySelector('[data-variants]')?.textContent || '[]');
      this.guide = this.querySelector('.size-guide');
      this.opener = this.querySelector('[data-size-guide]');
      this.addEventListener('change', () => this.update());
      this.addEventListener('click', (event) => this.onClick(event));
      this.guide?.addEventListener('close', () => {
        document.documentElement.style.overflow = '';
        this.opener?.setAttribute('aria-expanded', 'false');
        this.opener?.focus({ preventScroll: true });
      });
      this.update();
    }

    onClick(event) {
      if (event.target.closest('[data-size-guide]')) {
        this.guide.showModal();
        document.documentElement.style.overflow = 'hidden';
        this.opener.setAttribute('aria-expanded', 'true');
        return;
      }
      if (event.target.closest('.size-guide [data-close]') || this.isBackdropClick(event)) this.guide.close();
    }

    isBackdropClick(event) {
      if (event.target !== this.guide || !event.detail) return false;
      const box = this.guide.getBoundingClientRect();
      return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    }

    update() {
      const groups = [...this.querySelectorAll('fieldset')];
      const selected = groups.map((group) => group.querySelector('input:checked')?.value ?? null);
      const matches = (variant, wanted) => wanted.every((value, n) => variant.options[n] === value);
      const variant = this.variants.find((v) => matches(v, selected)) ?? null;

      for (const [k, group] of groups.entries()) {
        group.querySelector('[data-selected]').textContent = selected[k] ?? '';
        for (const input of group.querySelectorAll('input')) {
          const wanted = selected.map((value, n) => (n === k ? input.value : value));
          const soldOut = !this.variants.some((v) => v.available && matches(v, wanted));
          const label = input.nextElementSibling;
          label.classList.toggle('is-unavailable', soldOut);
          // Screen readers hear "sold out" too, not just see the line.
          const note = label.querySelector('[data-unavailable-text]');
          if (note) note.hidden = !soldOut;
        }
      }

      const { sectionId } = this.dataset;
      for (const input of document.querySelectorAll(`form[data-product-form="${sectionId}"] input[name="id"]`)) {
        input.value = variant?.id ?? '';
      }
      this.dispatchEvent(new CustomEvent('variant:change', { bubbles: true, detail: { sectionId, variant } }));
    }
  });
})();
