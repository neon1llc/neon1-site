// src/app/public/js/sheet-fit.js - Scales a form or template's sheet to its column before the first paint, so the
// page never shows it at print size while js/sheet.js (a module, so later) loads. Runs right after the sheet in the
// page (scripts/page-shell.mjs); js/sheet.js fit() keeps it fitted from then on, with the same sums. It also watches
// that the editor arrives (js/fill.js marks the sheet ready), since nothing else on the page would say it hadn't
(() => {
  const wrap = document.currentScript?.previousElementSibling;
  const sheet = wrap?.querySelector(":scope > .kc-sheet");
  if (!sheet) return;
  let column = false;
  try { column = (window.neon1Display?.() ?? localStorage).getItem("neon1.fill.view") === "column"; } catch { /* storage blocked: the pages */ }
  if (column && wrap.clientWidth < 600) wrap.classList.add("kc-flow");
  else {
    const scale = Math.min(1, wrap.clientWidth / (8.5 * 96));
    sheet.style.setProperty("--fit", String(scale));
    wrap.style.height = `${sheet.offsetHeight * scale}px`;
  }

  // The sheet waits out of sight until the editor has cut it into pages, so it is drawn once, with its page breaks and numbers, not as one long
  // column that then rearranges. Its room is kept meanwhile; if the editor is slow it shows anyway, uncut, after WAIT
  const WAIT = 2500;
  sheet.classList.add("kc-pending");
  const show = () => sheet.classList.remove("kc-pending");
  const waited = setTimeout(show, WAIT);
  // Shown in the frame after ready: js/fill.js cuts the pages in the frame it asked for before saying ready, so both land in one paint

  const printed = sheet.innerHTML;
  const note = document.createElement("p");
  note.className = "kc-viewing";
  note.setAttribute("role", "status");
  // Shows a status note above the sheet
  const say = (text) => { note.textContent = text; wrap.before(note); };
  // On a slow connection the page says what it's waiting for
  const slow = setTimeout(() => say("Getting this page ready to write on"), 4000);
  new MutationObserver((_, seen) => { clearTimeout(slow); clearTimeout(waited); requestAnimationFrame(show); note.remove(); seen.disconnect(); }).observe(sheet, { attributeFilter: ["data-ready"] });
  // A script or style that didn't arrive, or a page opened halfway through an update: it tries again once by itself,
  // and after that puts the printed pages back and leaves trying to the reader
  addEventListener("load", () => setTimeout(() => {
    const styled = [...document.querySelectorAll("link[rel=stylesheet]")].every((l) => l.sheet);
    const key = `neon1.retried:${location.pathname}`;
    let retried = "1";
    try {
      retried = sessionStorage.getItem(key);
      if ("ready" in sheet.dataset && styled) return sessionStorage.removeItem(key);
      if (!retried) sessionStorage.setItem(key, "1");
    } catch { /* storage blocked: no second try by itself */ }
    if ("ready" in sheet.dataset && (styled || retried)) return;
    if (!retried) return location.reload();
    clearTimeout(slow);
    show();
    sheet.innerHTML = printed;
    say("This page didn\u2019t finish loading, so it can\u2019t be written on yet.");
    const again = document.createElement("button");
    again.type = "button";
    again.className = "btn btn-ghost";
    again.textContent = "Reload";
    again.addEventListener("click", () => location.reload());
    note.append(again);
    addEventListener("online", () => location.reload());
  }));
})();
