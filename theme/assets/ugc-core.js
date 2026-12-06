export function wrapIndex(i, count) {
  return count > 0 ? ((i % count) + count) % count : 0;
}

export function canPreview({ reducedMotion, hover, saveData }) {
  return hover && !reducedMotion && saveData !== true;
}

export function findVariant(variants, selected) {
  if (selected.includes(null)) return null;
  return variants.find((v) => selected.every((o, n) => v.options[n] === o)) || null;
}

export function swipeDirection(dy, threshold = 48) {
  return dy <= -threshold ? 1 : dy >= threshold ? -1 : 0;
}

/** The card a slider starts on: the middle one (the left-middle of an even count), so both sides have cards. */
export function middleIndex(count) {
  return count > 0 ? Math.floor((count - 1) / 2) : 0;
}
