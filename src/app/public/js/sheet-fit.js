// src/app/public/js/sheet-fit.js - Scales a form or template's sheet to its column before the first paint, so the
// page never shows it at print size while js/sheet.js (a module, so later) loads. Runs right after the sheet in the
// page (scripts/page-shell.mjs); js/sheet.js fit() keeps it fitted from then on, with the same sums
(() => {
  const wrap = document.currentScript?.previousElementSibling;
  const sheet = wrap?.querySelector(":scope > .kc-sheet");
  if (!sheet) return;
  const scale = Math.min(1, wrap.clientWidth / (8.5 * 96));
  sheet.style.setProperty("--fit", String(scale));
  wrap.style.height = `${sheet.offsetHeight * scale}px`;
})();
