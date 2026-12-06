import { cairoParts, deliveryDates, formatRange } from '@theme/delivery-core';

// Delivery estimate (product page): upgrades the server's "Arrives in 2 days" to "Order now — arrives Saturday 6 Dec"
// (or "Order within 3h 20m — arrives …" while a cut-off is set and not yet passed), counted in Cairo time with
// Fridays off. The maths lives in delivery-core.js (unit tested).
for (const box of document.querySelectorAll('[data-delivery]')) {
  const d = box.dataset;
  const est = deliveryDates(cairoParts(), {
    cutoff: +d.cutoff || 0,
    min: +d.min,
    max: +d.max,
    skipFriday: d.skipFriday == 'true',
  });
  const range = formatRange(est);
  const time = d.time.replace('[h]', Math.floor(est.minutesLeft / 60)).replace('[m]', est.minutesLeft % 60);
  const html = (est.beforeCutoff ? d.countdown.replace('[time]', time) : d.later).replace('[range]', range);
  const out = box.querySelector('[data-delivery-text]');
  // The templates are the theme's own translations; the inserted values are numbers and formatted dates.
  if (out) out.innerHTML = html;
}
