// src/app/public/js/sheet-fit.js - Scales a form or template's sheet to its column before the first paint, so the
// page never shows it at print size while js/sheet.js (a module, so later) loads. Runs right after the sheet in the
// page (scripts/page-shell.mjs); js/sheet.js fit() keeps it fitted from then on, with the same sums.
//
// The pages are cut here too (js/sheet.js), and the toolbar and the view button are drawn, so what js/fill.js brings
// takes its place without moving anything
//
// The printed document is in sight from the first paint and stays there whatever happens to the editor. (It used to wait
// out of sight for the editor, and an editor that stalled left an empty page.) This also watches that the editor arrives
// (js/fill.js marks the sheet ready): one that breaks off halfway gets its printed pages back, and one that never comes
// is said so, since nothing else on the page would
(() => {
  // The editor's icons (js/fill.js)
  window.n1Icons = {
    undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
    redo: "m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
    bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zm0 7h7a3.5 3.5 0 0 1 0 7H7z",
    italic: "M10 5h8M6 19h8M14 5l-4 14",
    link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
    h: "M6 5v14M18 5v14M6 12h12",
    // The two list menus carry the plain icons every editor has; inside, each style's icon is its own marker
    bullets: "M10 6h10M10 12h10M10 18h10M4.5 6h.01M4.5 12h.01M4.5 18h.01",
    numbers: "M10 6h10M10 12h10M10 18h10M4 4h1v4M4 10.5a1 1 0 0 1 2 .5L4 14h2M4 16h2l-1 1.5a1 1 0 1 1-1 1.5",
    curves: "M10 6h10M10 12h10M10 18h10M3.5 4.5H5a2 2 0 0 1 2 2V8M3.5 10.5H5a2 2 0 0 1 2 2V14M3.5 16.5H5a2 2 0 0 1 2 2V20",
    steps: "M12 6h8M12 18h8M8.5 6a2.75 2.75 0 1 1-5.5 0a2.75 2.75 0 1 1 5.5 0M8.5 18a2.75 2.75 0 1 1-5.5 0a2.75 2.75 0 1 1 5.5 0M5.75 8.75v6.5",
    task: "M4 5h5v5H4zM13 7.5h7M4 14l2 2 3.5-3.5M13 16.5h7",
    numbered: "M3.5 7.5 5.5 6v12M10.5 6v12M20 6v12M10.5 12H20",
    plus: "M12 5v14M5 12h14",
    sub: "M7 8v11M17 8v11M7 13.5h10",
    small: "M8.5 11v8M15.5 11v8M8.5 15h7",
    quote: "M5 5v14M10 8h10M10 12h10M10 16h6",
    line: "M3 12h18",
    beside: "M3 7h8v10H3zM15 12h6M18 9v6",
    long: "M4 4h6M4 8h16v12H4zM7 12.5h10M7 16h7",
    blank: "M3 8h4M17 8h4M3 17h3M8.5 17h7M18 17h3",
    choice: "M3 9h6v6H3zM15 9h6v6h-6zM4.5 12l1.2 1.2L8 10.7",
    signatures: "M3 19h18M5 15c2-6 4-9 5.5-8S9 15 11 15s2-4 3.5-4 .5 3 2 3H19",
    figures: "M4 5h6M4 10h4M14 5h6M14 10h4M4 15h6M4 19h4M14 15h6M14 19h4",
    note: "M4 5h16v14H4zM8 10h8M8 14h5",
    warning: "M12 4 21 19H3zM12 10v4M12 16.5h.01",
    danger: "M12 3.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 1 1 0-17M12 8v5M12 16h.01",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
    field: "M4 6h6M4 11h16v5H4z",
    lineAdd: "M20 5v6a3 3 0 0 1-3 3H5M9 10l-4 4 4 4",
    table: "M3 5h18v14H3zM3 10h18M3 15h18M9 5v14M15 5v14",
    rowAdd: "M3 4h18v9H3zM3 8.5h18M12 16v5M9.5 18.5h5",
    colAdd: "M3 3h9v18H3zM7.5 3v18M16 12h5M18.5 9.5v5",
    rowDel: "M3 4h18v9H3zM3 8.5h18M9.5 18.5h5",
    colDel: "M3 3h9v18H3zM7.5 3v18M16 12h5",
    zoomIn: "M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 1 1 0-13M15.5 15.5 20 20M10.5 7.5v6M7.5 10.5h6",
    zoomOut: "M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 1 1 0-13M15.5 15.5 20 20M7.5 10.5h6",
  };
  const wrap = document.currentScript?.parentElement.querySelector(":scope > .kc-sheet-wrap");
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
  const doc = sheet.querySelector(":scope > .doc"), printed = sheet.innerHTML;
  const cut = () => {
    size();
    window.n1Sheet?.paginate(sheet, { flow: wrap.classList.contains("kc-flow") });
    size();
  };
  // The title is written in a span inside its heading (js/fill.js)
  const h1 = sheet.dataset.fill && sheet.querySelector(".titles h1");
  if (h1) {
    const title = document.createElement("span");
    title.className = "kc-title kc-head-field";
    title.append(...h1.childNodes);
    h1.append(title);
    sheet.querySelector(".titles .filled .blank")?.classList.add("kc-head-field");
  }
  cut();
  addEventListener("resize", size);

  // Someone coming back to what they wrote sees it arrive, not the blank page first: the sheet's words wait for the
  // editor, and no longer than a second, so a slow line still gets the printed page (css/fill.css)
  let draft = null;
  try { draft = sheet.dataset.fill && localStorage.getItem(`neon1.fill.${sheet.dataset.fill}`); } catch { /* storage blocked: no draft */ }
  if (draft) {
    sheet.classList.add("kc-draft-coming");
    setTimeout(() => sheet.classList.remove("kc-draft-coming"), 1000);
  }

  // The toolbar, as js/fill.js finds it before anything is written: nothing to undo yet
  if (sheet.dataset.fill) {
    const dock = document.createElement("div"), bar = document.createElement("div");
    dock.className = "kc-dock";
    bar.className = "kc-tools";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Formatting");
    for (const [id, label, menu] of [["undo", "Undo"], ["redo", "Redo"], [], ["bullets", "Bullets", true], ["numbers", "Numbers", true], ["plus", "Add", true], [], ["bold", "Bold"], ["italic", "Italic"], ["link", "Add link"]]) {
      const el = document.createElement(id ? "button" : "span");
      el.className = id ? `kc-tool${menu ? " has-menu" : ""}` : "kc-tools-sep";
      if (id) {
        Object.assign(el, { type: "button", title: label, disabled: id === "undo" || id === "redo", innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="0" y="0" width="24" height="24" fill="none" stroke="none"/><path d="${window.n1Icons[id]}"/></svg>` });
        el.setAttribute("aria-label", label);
        el.dataset.tool = id;
      }
      bar.append(el);
    }
    dock.append(bar);
    wrap.before(dock);
  }
  const view = document.querySelector(".kc-actions .kc-view");
  if (view) {
    view.textContent = wrap.classList.contains("kc-flow") ? "Page view" : "One column";
    view.hidden = wrap.clientWidth >= 600;
  }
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
  const unwritable = () => { document.querySelector(".kc-dock")?.remove(); if (view) view.hidden = true; say("This page didn\u2019t finish loading, so it can\u2019t be written on yet."); note.append(again); };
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
      if (view) view.hidden = true;
      cut();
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
