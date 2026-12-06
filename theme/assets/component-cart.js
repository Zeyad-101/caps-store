import { cartApi, emit, on, scrollLock, whenStyled } from '@theme/global';
import { messageOf, settleWithin, strandedGift, visibleItemCount } from '@theme/cart-core';

const SWIPE_DISTANCE = 60;
const QUANTITY_DEBOUNCE = 300;
/** How long checkout waits for a pending order note save before going ahead. */
const NOTE_WAIT = 4000;

let extras = null;
/** <cart-discount>, <cart-note>, <cart-gift-wrap> and <cart-look> only work in an open drawer: loaded then. */
const loadExtras = () =>
  (extras ??= import('@theme/cart-extras').catch((error) => {
    extras = null; // retry on the next open
    throw error;
  }));

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Updates a [data-keep] element that stays in the drawer: its state, free-shipping fill and [data-patch] regions. */
function patchKept(live, fresh) {
  if (fresh.dataset.state !== undefined) live.dataset.state = fresh.dataset.state;
  if (fresh.style.length) live.style.cssText = fresh.style.cssText;
  for (const region of fresh.querySelectorAll('[data-patch]')) {
    const target = live.querySelector(`[data-patch="${region.dataset.patch}"]`);
    if (target && target.innerHTML !== region.innerHTML) target.innerHTML = region.innerHTML;
  }
}

/**
 * <cart-drawer> (sections/cart-drawer.liquid): a modal <dialog> from the right; open() showModal()s, locks page scroll and
 * focuses the heading; closing (x, backdrop, Esc, swipe right) slides out, unlocks and returns focus to the trigger.
 * Listens `cart:open` and `cart:updated` (render + live-region announcement). render() keeps the scroll container,
 * the [data-keep] blocks (shipping bar, discount/note/gift block, look row) and the focused control (data-focus-key).
 * Added suggestion cards stay in their "Added" state until close; a gift-only cart is cleaned (strandedGift).
 * The discount, note, gift wrap and look elements live in component-cart-extras.js, imported on the first open.
 */
class CartDrawer extends HTMLElement {
  #dialog = null;
  #body = null;
  #status = null;
  #trigger = null;
  #abort = null;
  #unsubscribe = [];
  #locked = false;
  #closing = false;
  #closeTimer = 0;
  #fadeTimer = 0;
  #swipe = null;
  #sequence = 0;
  #held = null;
  #added = new Set();

  connectedCallback() {
    this.#dialog = this.querySelector(':scope > dialog');
    this.#body = this.querySelector('[data-cart-drawer-body]');
    this.#status = this.querySelector('[data-cart-status]');
    if (!this.#dialog || !this.#body) return;

    this.#abort = new AbortController();
    const { signal } = this.#abort;

    document.addEventListener('click', (event) => this.#onDocumentClick(event), { signal });
    this.#dialog.addEventListener('click', (event) => this.#onClick(event), { signal });
    // Esc: take over so the slide-out plays; focus return and unlock happen in #onClosed.
    this.#dialog.addEventListener(
      'cancel',
      (event) => {
        event.preventDefault();
        this.close();
      },
      { signal },
    );
    this.#dialog.addEventListener('close', () => this.#onClosed(), { signal });
    this.#dialog.addEventListener('pointerdown', (event) => this.#onPointerDown(event), { signal });
    this.#dialog.addEventListener('pointerup', (event) => this.#onPointerUp(event), { signal });
    this.#dialog.addEventListener('pointercancel', () => (this.#swipe = null), { signal });
    this.#dialog.addEventListener('submit', (event) => this.#onSubmit(event), { signal });

    this.#unsubscribe = [on('cart:open', () => this.open()), on('cart:updated', (event) => this.#onUpdated(event.detail))];
    if (this.hasAttribute('data-gift-stranded')) this.#dropGift();
  }

  disconnectedCallback() {
    this.#abort?.abort();
    for (const off of this.#unsubscribe) off();
    this.#unsubscribe = [];
    clearTimeout(this.#closeTimer);
    clearTimeout(this.#fadeTimer);
    this.#release();
  }

  get isOpen() {
    return this.#dialog?.open === true;
  }

  /** @param {Element} [trigger] The control that opened the drawer; focus returns to it on close. */
  open(trigger) {
    if (!this.#dialog || this.#dialog.open) return;
    const active = document.activeElement;
    const from = trigger ?? (active && active !== document.body ? active : null) ?? document.querySelector('[data-cart-open]');
    whenStyled(() => this.#show(from)); // never an unstyled dialog
  }

  #show(trigger) {
    if (this.#dialog.open) return;
    this.#trigger = trigger;
    loadExtras().catch(() => {});
    clearTimeout(this.#closeTimer);
    this.#closing = false;

    this.#dialog.showModal();
    if (!this.#locked) {
      this.#locked = true;
      scrollLock.lock();
      emit('overlay:change', { open: true, source: 'cart-drawer' });
    }
    // Flush the closed (off-screen) style so the slide has a starting frame.
    void this.#dialog.offsetWidth;
    this.#dialog.classList.add('is-open');
    this.#body.querySelector('[data-focus-key="title"]')?.focus({ preventScroll: true });
  }

  close() {
    if (!this.#dialog?.open || this.#closing) return;
    this.#closing = true;
    clearTimeout(this.#closeTimer);
    this.#dialog.classList.remove('is-open');
    const duration = reducedMotion() ? 0 : this.#slideDuration();
    if (duration === 0) this.#dialog.close();
    else this.#closeTimer = setTimeout(() => this.#dialog.close(), duration);
  }

  /** Keeps focus on the control with this data-focus-key through the next render ('' = send it to the heading). */
  holdFocus(key) {
    this.#held = { key };
  }

  /** Drops a hold when the update failed and nothing is going to render. */
  releaseFocus() {
    this.#held = null;
  }

  /** Tells screen readers an update is under way (polite live region). */
  announceUpdating() {
    this.#say(this.dataset.statusUpdating ?? '');
  }

  /** Swaps the drawer content from the cart-drawer section HTML. */
  render(sectionsHtml) {
    if (!this.#body || !sectionsHtml) return;
    const next = new DOMParser().parseFromString(sectionsHtml, 'text/html').querySelector('[data-cart-drawer-body]');
    if (!next) return;

    const active = document.activeElement;
    const focusInside = active instanceof HTMLElement && this.#body.contains(active);
    // Disabled controls drop focus to <body>; a held key stands in for it, but never pulls focus back from elsewhere.
    const focusLost = !active || active === document.body;
    const held = this.#held;
    this.#held = null;
    const hadFocus = focusInside || (held !== null && focusLost);
    const focusKey = held?.key || (focusInside ? active.closest('[data-focus-key]')?.dataset.focusKey : undefined);
    const wasEmpty = this.#body.querySelector('[data-cart-empty-title]') !== null;
    const added = [...this.#added].flatMap((id) => {
      const item = this.#body.querySelector(`[data-suggest-card][data-product-id="${id}"]`)?.closest('li');
      return item ? [[item, [...item.parentNode.children].indexOf(item)]] : [];
    });

    this.#swap(next);
    this.#keepAdded(added, active);

    const isEmpty = this.#body.querySelector('[data-cart-empty-title]') !== null;
    if (focusKey) this.#findKey(focusKey)?.focus({ preventScroll: true });
    // The focused control is gone (a line was removed, the card + was used): hand focus to the heading.
    if (hadFocus && !this.#body.contains(document.activeElement)) this.#focusLandmark();
    if (wasEmpty !== isEmpty && !reducedMotion()) this.#fadeIn();
  }

  /** Replaces the body content; [data-keep] elements stay in place and are patched. */
  #swap(next) {
    const body = this.#body;
    const scroll = body.querySelector('[data-cart-scroll]');
    const incoming = next.querySelector('[data-cart-scroll]');
    if (!scroll || !incoming) {
      body.replaceChildren(...next.childNodes);
      return;
    }

    // [data-keep] elements present on both sides stay in place and are patched; everything around them is replaced.
    const live = new Map();
    for (const child of scroll.children) if (child.dataset.keep) live.set(child.dataset.keep, child);
    let tail = null;
    const after = () => (tail ? tail.nextSibling : scroll.firstChild);
    for (const node of [...incoming.childNodes]) {
      const kept = node.dataset?.keep ? live.get(node.dataset.keep) : undefined;
      if (kept) {
        while (after() && after() !== kept) after().remove();
        patchKept(kept, node);
        tail = kept;
      } else {
        if (tail) tail.after(node);
        else scroll.prepend(node);
        tail = node;
      }
    }
    while (after()) after().remove();

    this.#replaceOrToggle(body.querySelector('[data-cart-header]'), next.querySelector('[data-cart-header]'), scroll, 'before');
    this.#replaceOrToggle(body.querySelector('[data-cart-footer]'), next.querySelector('[data-cart-footer]'), scroll, 'after');
  }

  /** Replaces `current` with `incoming`, adds it next to `anchor` when new, or removes `current` when gone. */
  #replaceOrToggle(current, incoming, anchor, placement) {
    if (current && incoming) current.replaceWith(incoming);
    else if (current) current.remove();
    else if (incoming) anchor[placement](incoming);
  }

  /** Re-inserts the suggestion cards the shopper added (now in the cart, so left out by the server) in their "Added" state. */
  #keepAdded(items, active) {
    const list = this.#body.querySelector('[data-suggest-list]');
    if (!list) return;
    for (const [item, index] of items) {
      const card = item.firstElementChild;
      if (list.querySelector(`[data-product-id="${card.dataset.productId}"]`)) continue;
      const button = card.querySelector('[data-suggest-add]');
      card.classList.add('is-added');
      // type=button: Enter must not add it again. <product-form> only clears aria-busy on submit buttons, so do it here.
      button.type = 'button';
      button.removeAttribute('aria-busy');
      button.removeAttribute('aria-label');
      button.setAttribute('aria-disabled', 'true');
      list.insertBefore(item, list.children[index] ?? null);
      if (item.contains(active)) button.focus({ preventScroll: true });
    }
  }

  #dropGift() {
    cartApi.change({ id: this.dataset.giftWrapVariant, quantity: 0 }).catch(() => {});
  }

  #fadeIn() {
    clearTimeout(this.#fadeTimer);
    this.#body.classList.remove('is-fading');
    void this.#body.offsetWidth;
    this.#body.classList.add('is-fading');
    this.#fadeTimer = setTimeout(() => this.#body.classList.remove('is-fading'), 220);
  }

  #findKey(key) {
    for (const element of this.#body.querySelectorAll('[data-focus-key]')) {
      if (element.dataset.focusKey === key) return element;
    }
    return null;
  }

  /** The empty-state heading when the cart is empty, else the drawer title. */
  #focusLandmark() {
    const heading = this.#body.querySelector('[data-cart-empty-title]') ?? this.#body.querySelector('[data-focus-key="title"]');
    heading?.focus({ preventScroll: true });
  }

  async #onUpdated(detail) {
    const sequence = ++this.#sequence;
    let html = detail?.sections?.['cart-drawer'];
    // A response without the section (it was not requested, or the proxy dropped it): fetch it ourselves.
    html ??= await this.#fetchSection();
    if (sequence !== this.#sequence) return;
    this.render(html);
    if (detail?.cart) this.#announce(detail.cart);
    if (strandedGift(detail?.cart ?? {}, Number(this.dataset.giftWrapVariant))) this.#dropGift();
  }

  async #fetchSection() {
    try {
      const url = new URL(window.Shopify?.routes?.root ?? '/', location.origin);
      url.searchParams.set('section_id', 'cart-drawer');
      const response = await fetch(url);
      return response.ok ? await response.text() : undefined;
    } catch {
      return undefined;
    }
  }

  /** Writes "Cart updated, 3 items" into the polite live region. */
  #announce(cart) {
    const giftId = Number(this.dataset.giftWrapVariant) || undefined;
    const count = visibleItemCount(cart, giftId);
    const template = count <= 0 ? this.dataset.statusEmpty : count === 1 ? this.dataset.statusOne : this.dataset.statusOther;
    this.#say((template ?? '').replace('[count]', String(count)));
  }

  /** Sets the live region text (cleared first so equal text re-announces). */
  #say(text) {
    if (!this.#status) return;
    this.#status.textContent = '';
    requestAnimationFrame(() => {
      if (this.#status) this.#status.textContent = text;
    });
  }

  #onDocumentClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    const trigger = target?.closest('[data-cart-open]');
    if (!trigger) return;
    event.preventDefault();
    this.open(trigger);
  }

  #onSubmit(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const card = form.closest('[data-suggest-card]');
    if (card) this.#added.add(card.dataset.productId);
    else if (form.matches('.cart-discount__form')) {
      // <cart-discount> prevents this itself. Not defined yet: replay once it is, or post natively if it cannot load.
      if (event.defaultPrevented) return;
      event.preventDefault();
      loadExtras().then(
        () => form.requestSubmit(),
        () => form.submit(),
      );
    } else if (form.matches('.cart-drawer__checkout')) {
      // WebKit does not blur a focused textarea on a button tap, so `change` may not have fired: save it now, and
      // submit once the save is done or after NOTE_WAIT, so checkout always goes ahead. The textarea belongs to this
      // form (form="CartDrawerCheckout"), so the POST carries the note even when the save did not make it.
      // One-shot: the re-submit after the wait skips this.
      if (form.dataset.noteFlushed) return void delete form.dataset.noteFlushed;
      const saving = this.querySelector('cart-note')?.flush?.();
      if (!saving) return;
      event.preventDefault();
      settleWithin(saving, NOTE_WAIT).then(() => {
        form.dataset.noteFlushed = '1';
        form.requestSubmit(event.submitter);
      });
    }
  }

  #onClick(event) {
    // The dialog fills its own box, so a click that targets it is a click on the backdrop.
    if (event.target === this.#dialog) {
      this.close();
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-cart-close]')) this.close();
    // A code's remove button pressed before <cart-discount> was defined: press it again once it is.
    const remove = target?.closest('[data-discount-remove]');
    if (remove && !customElements.get('cart-discount')) loadExtras().then(() => remove.isConnected && remove.click(), () => {});
  }

  /** Runs on the dialog's `close` event, however it closed: reset, unlock, hand focus back. */
  #onClosed() {
    clearTimeout(this.#closeTimer);
    this.#closing = false;
    this.#added.clear();
    this.#dialog.classList.remove('is-open');
    this.#release();
    // The opener may sit inside a dialog that has closed since (quick view adds, then closes): fall back to the cart icon.
    const usable = this.#trigger?.isConnected && this.#trigger.checkVisibility?.() !== false;
    const trigger = usable ? this.#trigger : document.querySelector('[data-cart-open]');
    this.#trigger = null;
    trigger?.focus({ preventScroll: true });
  }

  #release() {
    if (!this.#locked) return;
    this.#locked = false;
    scrollLock.unlock();
    emit('overlay:change', { open: false, source: 'cart-drawer' });
  }

  /** The slide-out length in ms, read from the CSS transition so the two never drift apart. */
  #slideDuration() {
    const [first] = getComputedStyle(this.#dialog).transitionDuration.split(',');
    const value = parseFloat(first);
    if (Number.isNaN(value)) return 0;
    return first.trim().endsWith('ms') ? value : value * 1000;
  }

  #onPointerDown(event) {
    // Touch and pen only: a mouse drag is not a swipe. Fields and opted-out rows (horizontal scrollers) keep their gestures.
    if (event.pointerType === 'mouse') return;
    if (event.target instanceof Element && event.target.closest('[data-swipe-ignore], input, textarea, select')) return;
    this.#swipe = { x: event.clientX, y: event.clientY };
  }

  #onPointerUp(event) {
    const start = this.#swipe;
    this.#swipe = null;
    if (!start) return;
    const direction = getComputedStyle(this.#dialog).direction === 'rtl' ? -1 : 1;
    const dx = (event.clientX - start.x) * direction;
    const dy = event.clientY - start.y;
    if (dx > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) this.close();
  }
}

/**
 * <cart-line> (snippets/cart-line.liquid): qty edits debounce 300 ms into one change.js (0 removes); the variant select
 * adds the new variant first, then removes the old line, with one render; a refused request re-reads the cart (stock
 * caps still apply) and shows the error inline. Controls are disabled and aria-busy while pending.
 */
class CartLine extends HTMLElement {
  #abort = null;
  #drawer = null;
  #timer = 0;
  #selectTimer = 0;
  #pending = false;
  #focused = false;

  connectedCallback() {
    this.#drawer = this.closest('cart-drawer');
    this.#abort = new AbortController();
    const { signal } = this.#abort;
    this.addEventListener('click', (event) => this.#onClick(event), { signal });
    this.addEventListener('change', (event) => this.#onChange(event), { signal });
  }

  disconnectedCallback() {
    this.#abort?.abort();
    clearTimeout(this.#selectTimer);
    if (!this.#timer) return;
    clearTimeout(this.#timer);
    this.#timer = 0;
    this.#commit();
  }

  /** Shows `message` in the inline error slot (ink border, alert icon). */
  showError(message) {
    const slot = this.querySelector('[data-line-error]');
    const text = this.querySelector('[data-line-error-text]');
    if (!slot || !text) return;
    slot.hidden = false;
    text.textContent = message;
  }

  #hideError() {
    const slot = this.querySelector('[data-line-error]');
    if (slot) slot.hidden = true;
    const text = this.querySelector('[data-line-error-text]');
    if (text) text.textContent = '';
  }

  get #key() {
    return this.dataset.lineKey ?? '';
  }

  get #quantity() {
    return Number(this.dataset.quantity) || 0;
  }

  get #input() {
    return this.querySelector('[data-qty-input]');
  }

  /** The quantity the shopper sees in the field; falls back to the cart's when it is not a whole number >= 0. */
  #displayed() {
    const value = Number.parseInt(this.#input?.value ?? '', 10);
    return Number.isInteger(value) && value >= 0 ? value : this.#quantity;
  }

  #onClick(event) {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (!button || this.#pending) return;
    if (button.matches('[data-qty-minus]')) this.#step(-1);
    else if (button.matches('[data-qty-plus]')) this.#step(1);
    else if (button.matches('[data-line-remove]')) this.#remove();
  }

  #onChange(event) {
    if (this.#pending || !(event.target instanceof Element)) return;
    if (event.target.matches('[data-qty-input]')) this.#schedule();
    else if (event.target.matches('[data-variant-select]')) {
      // Arrowing through a closed select fires change on every step (Windows): wait until the shopper settles.
      const select = event.target;
      clearTimeout(this.#selectTimer);
      this.#selectTimer = setTimeout(() => this.#swap(select), 700);
    }
  }

  #step(delta) {
    const input = this.#input;
    if (!input) return;
    input.value = String(Math.max(0, this.#displayed() + delta));
    this.#schedule();
  }

  #schedule() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = 0;
      this.#commit();
    }, QUANTITY_DEBOUNCE);
  }

  #commit() {
    const quantity = this.#displayed();
    if (this.#input) this.#input.value = String(quantity);
    if (quantity === this.#quantity) return;
    if (quantity === 0) {
      this.#remove();
      return;
    }
    this.#run(() => cartApi.change({ id: this.#key, quantity }));
  }

  #remove() {
    clearTimeout(this.#timer);
    this.#timer = 0;
    // Focus goes to a neighbour's remove button; with no neighbour the drawer sends it to the empty heading.
    const item = this.closest('li');
    const neighbour = item?.nextElementSibling ?? item?.previousElementSibling;
    const next = neighbour?.querySelector('[data-line-remove]')?.dataset.focusKey ?? '';
    // Removing the last real item also removes the gift wrap line, inside the same queue entry: one render, clean empty state.
    this.#run(
      () =>
        cartApi.batch(async (cart) => {
          let result = await cart.change({ id: this.#key, quantity: 0 }, { silent: true });
          const giftId = Number(this.#drawer?.dataset.giftWrapVariant);
          if (result.cart && strandedGift(result.cart, giftId)) {
            // If this fails the drawer's own check on the update retries it.
            result = await cart.change({ id: String(giftId), quantity: 0 }, { silent: true }).catch(() => result);
          }
          emit('cart:updated', result);
        }),
      next,
    );
  }

  #swap(select) {
    clearTimeout(this.#timer);
    this.#timer = 0;
    const variantId = Number(select.value);
    const quantity = this.#displayed() || this.#quantity;
    const key = this.#key;
    // One queue entry: nothing else can run between the add and the removal / rollback, and one render ends it.
    this.#run(() =>
      cartApi.batch(async (cart) => {
        const items = (await cart.get()).items ?? [];
        const before = items.find((item) => item.variant_id === variantId)?.quantity ?? 0;
        // Keep what the old line carried (gift note, engraving, subscription) on the new variant.
        const old = items.find((item) => item.key === key);
        const line = { id: variantId, quantity };
        if (old?.properties && Object.keys(old.properties).length) line.properties = old.properties;
        const plan = old?.selling_plan_allocation?.selling_plan?.id;
        if (plan) line.selling_plan = plan;
        let added;
        try {
          added = await cart.add([line], { silent: true });
        } catch (error) {
          // add.js applies a stock cap before refusing ("Only 2 items were added"): put the new variant back to
          // what it was so a failed swap leaves the cart as it was, render that once, and report the error.
          error.synced = await this.#rollback(cart, variantId, before);
          throw error;
        }
        let result;
        try {
          result = await cart.change({ id: key, quantity: 0 }, { silent: true });
        } catch (error) {
          // Both variants are in the cart now: render what is true and say the old line could not be removed.
          emit('cart:updated', added);
          findLine(key)?.showError(messageOf(error, this));
          return;
        }
        const created = result.cart?.items?.find((item) => item.variant_id === variantId);
        if (created) this.#hold(`variant-${created.key}`);
        emit('cart:updated', result);
      }),
    );
  }

  /** Undoes a refused swap's add (renders only if needed). Returns true when the cart is known to be right. */
  async #rollback(cart, variantId, before) {
    try {
      const line = (await cart.get()).items?.find((item) => item.variant_id === variantId);
      if (!line || line.quantity === before) return true;
      emit('cart:updated', await cart.change({ id: line.key, quantity: before }, { silent: true }));
      return true;
    } catch {
      return false;
    }
  }

  /** Runs one mutation with the pending state around it; `focus` overrides the focus key to hold. */
  async #run(task, focus) {
    const active = document.activeElement;
    const focusKey = active instanceof Element && this.contains(active) ? (active.closest('[data-focus-key]')?.dataset.focusKey ?? null) : null;
    this.#focused = focusKey !== null;
    this.#hideError();
    this.#setPending(true);
    this.#hold(focus ?? focusKey ?? '');
    this.#drawer?.announceUpdating();
    try {
      await task();
      this.#setPending(false);
    } catch (error) {
      // A refused change can still have moved the cart (stock caps: "Only 2 items were added"): render what it holds.
      if (error?.status && !error.synced) await cartApi.update({}).catch(() => {});
      this.#drawer?.releaseFocus();
      // The line may have been replaced by the render above or an earlier queued update: use the one on screen.
      const line = this.isConnected ? this : findLine(this.#key);
      line?.#recover(focusKey);
      line?.showError(messageOf(error, this));
    }
  }

  #hold(key) {
    if (this.#focused) this.#drawer?.holdFocus(key);
  }

  /** After a failure: server truth back in the fields, controls on, focus where it was. */
  #recover(focusKey) {
    this.#setPending(false);
    const input = this.#input;
    if (input) input.value = String(this.#quantity);
    const select = this.querySelector('[data-variant-select]');
    if (select) select.value = this.dataset.variantId ?? '';
    if (!focusKey) return;
    for (const control of this.querySelectorAll('[data-focus-key]')) {
      if (control.dataset.focusKey === focusKey) control.focus({ preventScroll: true });
    }
  }

  #setPending(on) {
    this.#pending = on;
    this.classList.toggle('is-updating', on);
    if (on) this.setAttribute('aria-busy', 'true');
    else this.removeAttribute('aria-busy');
    for (const control of this.querySelectorAll('button, input, select')) control.disabled = on;
  }
}

function findLine(key) {
  for (const line of document.querySelectorAll('cart-line')) {
    if (line.dataset.lineKey === key) return line;
  }
  return null;
}

if (!customElements.get('cart-drawer')) customElements.define('cart-drawer', CartDrawer);
if (!customElements.get('cart-line')) customElements.define('cart-line', CartLine);
