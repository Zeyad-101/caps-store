import { openModal, closeModal } from '@theme/modal-core';

// Quick view: a [data-quick-view] button on a product card opens one shared <dialog>, filled with
// sections/quick-view.liquid for that product. component-product.js (imported on first use) drives the picker and buy
// buttons inside; adding to the cart closes the dialog as the cart drawer opens.
let dialog;

function shell() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.className = 'quick-view-dialog';
  dialog.setAttribute('aria-labelledby', 'QuickViewTitle');
  dialog.addEventListener('click', (e) => e.target.closest('[data-qv-close]') && closeModal(dialog));
  document.body.append(dialog);
  import('@theme/global').then(({ on }) => on('cart:open', () => closeModal(dialog)));
  return dialog;
}

// Only the latest request may fill the dialog: open A, then B before A answers, and A's late reply is dropped.
let latest = 0;

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-quick-view]');
  if (!b || b.ariaBusy == 'true') return;
  e.preventDefault();
  b.ariaBusy = 'true';
  const mine = ++latest;
  try {
    const url = new URL(b.dataset.quickView, location.href);
    url.searchParams.set('section_id', 'quick-view');
    const [r] = await Promise.all([fetch(url, { signal: AbortSignal.timeout?.(15000) }), import('@theme/product')]);
    if (!r.ok) throw new Error(r.status);
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    if (mine != latest) return;
    const d = shell();
    d.replaceChildren(...doc.body.firstElementChild.childNodes);
    openModal(d, b);
  } catch {
    if (mine == latest) location.assign(b.dataset.quickView);
  } finally {
    b.ariaBusy = 'false';
  }
});
