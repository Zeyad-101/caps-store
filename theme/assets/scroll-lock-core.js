/**
 * Reference-counted scroll lock. Sets `data-overlay` on the element on the
 * first lock and removes it on the last unlock, so stacked overlays
 * (drawer + dialog) never release the page early.
 * No DOM access at import time: safe to import in Node tests.
 * @param {{ setAttribute(name: string, value: string): void, removeAttribute(name: string): void }} el
 * @returns {{ lock(): void, unlock(): void, readonly depth: number }}
 */
export function createScrollLock(el) {
  let depth = 0;
  return {
    lock() {
      depth += 1;
      if (depth === 1) el.setAttribute('data-overlay', '');
    },
    unlock() {
      if (depth === 0) return;
      depth -= 1;
      if (depth === 0) el.removeAttribute('data-overlay');
    },
    get depth() {
      return depth;
    },
  };
}
