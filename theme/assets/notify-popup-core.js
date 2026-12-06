/**
 * Notify me pop-up: what a visitor sees when a page opens. Pure, no DOM: safe to import in Node tests.
 *
 * Every new visit (browser session) gets the full pop-up after the owner's delay, whether the shopper closed it or
 * signed up last time. Once closed or signed up in this visit, it stays shut on refreshes and other pages; only the
 * hero's Notify pill reopens it ('manual'). Phones with "Open the pop-up on phones" off are always 'manual'.
 *
 * @param {{ sessionDone?: boolean, phone?: boolean, showOnMobile?: boolean }} state
 * @returns {'popup' | 'manual'}
 */
export function notifyPopupStart({ sessionDone = false, phone = false, showOnMobile = true }) {
  if (sessionDone) return 'manual';
  if (phone && !showOnMobile) return 'manual';
  return 'popup';
}

/** sessionStorage key: '1' once the pop-up was closed or signed up in this browser session (tab). */
export const NOTIFY_SESSION_KEY = 'demo-notify-popup-session';
