// src/app/public/js/sheet-fit.js - Scales a form or template's sheet to its column before the first paint, so the
// page never shows it at print size while js/sheet.js (a module, so later) loads. Runs right after the sheet in the
// page (scripts/page-shell.mjs); js/sheet.js fit() keeps it fitted from then on, with the same sums.
//
// The printed document is in sight from the first paint and stays there whatever happens to the editor. (It used to wait
// out of sight for the editor, and an editor that stalled left an empty page.) This also watches that the editor arrives
// (js/fill.js marks the sheet ready): one that breaks off halfway gets its printed pages back, and one that never comes
// is said so, since nothing else on the page would
(() => {
  const wrap = document.currentScript?.previousElementSibling;
  const sheet = wrap?.querySelector(":scope > .kc-sheet");
  if (!sheet) return;
  let column = false;
  try { column = (window.neon1Display?.() ?? localStorage).getItem("neon1.fill.view") === "column"; } catch { /* storage blocked: the pages */ }
  const size = () => {
    const flow = column && wrap.clientWidth < 600;
    wrap.classList.toggle("kc-flow", flow);
    if (flow) { sheet.style.removeProperty("--fit"); wrap.style.removeProperty("height"); return; }
    const scale = Math.min(1, wrap.clientWidth / (8.5 * 96));
    sheet.style.setProperty("--fit", String(scale));
    wrap.style.height = `${sheet.offsetHeight * scale}px`;
  };
  size();
  addEventListener("resize", size);

  const doc = sheet.querySelector(":scope > .doc"), printed = sheet.innerHTML;
  const ready = () => "ready" in sheet.dataset;
  const note = document.createElement("p");
  note.className = "kc-viewing";
  note.setAttribute("role", "status");
  // Shows a status note above the sheet
  const say = (text) => { note.textContent = text; wrap.before(note); };
  const again = document.createElement("button");
  again.type = "button";
  again.className = "btn btn-ghost";
  again.textContent = "Reload";
  again.addEventListener("click", () => location.reload());
  const unwritable = () => { say("This page didn\u2019t finish loading, so it can\u2019t be written on yet."); note.append(again); };
  // On a slow connection the page says what it's waiting for, and after a while offers another try. A request that never
  // ends holds the load event back for good, so neither waits for that
  const timers = [setTimeout(() => say("Getting this page ready to write on"), 4000), setTimeout(unwritable, 15000)];
  const settle = () => timers.forEach(clearTimeout);

  // The editor starts in one go: by the time this is told that it emptied the document, it is ready or it broke off
  const watch = new MutationObserver((changes) => {
    if (ready()) {
      settle();
      note.remove();
      removeEventListener("resize", size);
    } else if (changes.some((c) => c.target === doc && c.removedNodes.length)) {
      sheet.innerHTML = printed;
      document.querySelector(".kc-dock")?.remove();
      size();
    } else return;
    watch.disconnect();
  });
  watch.observe(sheet, { attributeFilter: ["data-ready"], childList: true, subtree: true });

  // A script or style that didn't arrive, or a page opened halfway through an update: it tries again once by itself, when
  // the site can be reached, and after that leaves trying to the reader
  addEventListener("load", () => setTimeout(async () => {
    const styled = [...document.querySelectorAll("link[rel=stylesheet]")].every((l) => l.sheet);
    const key = `neon1.retried:${location.pathname}`;
    let retried = "1";
    try {
      retried = sessionStorage.getItem(key);
      if (ready() && styled) return sessionStorage.removeItem(key);
      if (!retried) sessionStorage.setItem(key, "1");
    } catch { /* storage blocked: no second try by itself */ }
    if (ready() && (styled || retried)) return;
    if (!retried && await fetch(location.pathname, { method: "HEAD", cache: "no-store" }).then((r) => r.ok, () => false)) return location.reload();
    if (ready()) return;
    settle();
    unwritable();
    addEventListener("online", () => location.reload());
  }));
})();
