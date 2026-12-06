/**
 * Phone numbers typed by Egyptian shoppers: Arabic-Indic (٠-٩) or Persian (۰-۹) digits, spaces, dashes, dots and
 * brackets are all fine; the stored value is Western digits with an optional leading +. Pure helpers (Node tests)
 * plus bindPhoneFields() for the signup and back-in-stock forms.
 */
const EASTERN = /[٠-٩۰-۹]/g;
const SEPARATORS = /[\s\-‐-―.()]/g;

/** "٠١٠ ١٢٣٤-٥٦٧٨" → "01012345678"; "+20 10 1234 5678" → "+201012345678". */
export function normalizePhone(raw) {
  const western = String(raw ?? '').replace(EASTERN, (d) => String((d.charCodeAt(0) & 0xf) % 10));
  const plus = western.trim().startsWith('+') ? '+' : '';
  return plus + western.replace(SEPARATORS, '').replace(/\+/g, '');
}

/** 10 to 15 digits, optional leading +. */
export function isValidPhone(normalized) {
  return /^\+?\d{10,15}$/.test(String(normalized ?? ''));
}

/** Customer tag that carries the number: tags are added to a customer, never replaced, so nothing gets wiped. */
export function phoneTag(normalized) {
  return `phone-${String(normalized).replace(/^\+/, '')}`;
}

/**
 * Normalizes every input[data-phone] in `root` when it changes (before the browser validates on submit) and right
 * before its form posts. An invalid number gets the field's data-invalid message as its custom validity.
 * @param {ParentNode} root
 * @param {(input: HTMLInputElement, normalized: string) => void} [onValue] e.g. to write the phone tag
 */
export function bindPhoneFields(root, onValue) {
  for (const input of root.querySelectorAll('input[data-phone]')) {
    if (input.dataset.phoneBound) continue;
    input.dataset.phoneBound = '1';
    const apply = () => {
      if (!input.value.trim()) return input.setCustomValidity('');
      const value = normalizePhone(input.value);
      input.value = value;
      input.setCustomValidity(isValidPhone(value) ? '' : input.dataset.invalid || 'Invalid phone number');
      if (isValidPhone(value)) onValue?.(input, value);
    };
    input.addEventListener('input', () => input.setCustomValidity(''));
    input.addEventListener('change', apply);
    input.addEventListener('keydown', (e) => e.key === 'Enter' && apply());
    input.form?.addEventListener('submit', apply, { capture: true });
  }
}
