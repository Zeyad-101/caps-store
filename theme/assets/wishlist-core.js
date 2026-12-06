/**
 * Wishlist store over a minimal storage interface. No DOM access, so Node tests can import it.
 * Reads storage on every call, so changes made by another tab are picked up without extra wiring.
 * @param {{ getItem(key: string): string | null, setItem(key: string, value: string): void }} storage
 * @param {{ key?: string, max?: number }} [options]
 */
export function createWishlist(storage, { key = 'demo:wishlist', max = 100 } = {}) {
  /** @type {string[] | null} Sticky in-memory list: set once storage cannot be read or written, then serves every read for this page view. */
  let memory = null;

  /** @returns {string[]} */
  function list() {
    if (memory) return memory;
    let raw;
    try {
      raw = storage.getItem(key);
    } catch {
      memory = [];
      return memory;
    }
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return [...new Set(parsed.filter((handle) => typeof handle === 'string' && handle))];
    } catch {
      return [];
    }
  }

  /** @param {string[]} handles */
  function save(handles) {
    if (memory) {
      memory = handles;
      return;
    }
    try {
      storage.setItem(key, JSON.stringify(handles));
    } catch {
      // Storage full or blocked: from now on the in-memory copy is the source of truth for this page view.
      memory = handles;
    }
  }

  return {
    list,
    /** @param {string} handle */
    has: (handle) => list().includes(handle),
    count: () => list().length,
    /**
     * @param {string} handle
     * @returns {boolean} true when the handle is now saved.
     */
    toggle(handle) {
      const handles = list();
      const saved = !handles.includes(handle);
      const next = saved ? [...handles, handle].slice(-max) : handles.filter((h) => h !== handle);
      save(next);
      return saved;
    },
  };
}
