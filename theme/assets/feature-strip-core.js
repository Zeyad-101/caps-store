export const activeIndex = (x, at, max) => x < max - 1 ? at.filter((s, i) => s + at[i - 1] < 2 * x).length : at.length - 1;
