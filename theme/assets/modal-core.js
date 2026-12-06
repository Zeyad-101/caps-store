import { scrollLock } from '@theme/global';

// Shared dialog behaviour for every overlay after the collection filters (quick view, size guide, lightbox, notify):
// showModal (focus stays inside, Esc closes), page scroll locked while open, a click on the backdrop closes, and
// focus goes back to the control that opened it. The opener's aria-expanded follows the dialog.
const openers = new WeakMap();

function bind(d) {
  if (d.dataset.modal) return;
  d.dataset.modal = '1';
  d.addEventListener('click', (e) => {
    if (e.target != d) return;
    const r = d.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (e.detail && !inside) closeModal(d);
  });
  d.addEventListener('close', () => {
    scrollLock.unlock();
    const o = openers.get(d);
    openers.delete(d);
    o?.setAttribute('aria-expanded', 'false');
    if (o?.isConnected) o.focus({ preventScroll: true });
  });
}

export function openModal(d, opener = document.activeElement) {
  if (!d || d.open) return;
  bind(d);
  openers.set(d, opener);
  opener?.setAttribute?.('aria-expanded', 'true');
  d.showModal();
  scrollLock.lock();
}

export function closeModal(d) {
  if (d?.open) d.close();
}
