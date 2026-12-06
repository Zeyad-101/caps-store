export function nextIndex(current, count, step = 1) {
  return count <= 1 ? 0 : (((current + step) % count) + count) % count;
}

export function shouldAutoplay({ slideCount, autoplay, reducedMotion }) {
  return slideCount >= 2 && autoplay && !reducedMotion;
}

export function canPlayVideo({ reducedMotion, saveData, effectiveType }) {
  return !reducedMotion && saveData !== true && effectiveType !== 'slow-2g' && effectiveType !== '2g';
}

const pad = (n) => String(n).padStart(2, '0');

export function counterText(index, count) {
  return `${pad(index + 1)} / ${pad(count)}`;
}
