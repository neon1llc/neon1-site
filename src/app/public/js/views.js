// src/app/public/js/views.js - The landing's section links, folds, and remembered position; without html[data-pace] it also
// moves the page one section ("view") at a time, as below.
//
// Wheel, trackpad, and finger scroll natively, with the platform's own momentum, so a soft flick moves a little and a strong
// one can run through several views. Once the scroll has stopped, the page eases to the nearest view edge, like a wheel
// settling on its pointer: a soft flick that crossed an edge falls back, a stronger one carries on and lands on the next.
// Views taller than the screen scroll freely until their edge. The first arrival at a view plays its entrance once: the heading
// fades in, then each piece rises into place in order. Later visits fade the whole view. Keys and links settle with the same ease.
//
// Motion (motion.dev, MIT) runs the animations. With reduced motion or without
// Motion, the page scrolls natively and everything is visible. Turning on reduced
// motion while the page is open hands scrolling back to the browser at once, and
// a setup error shows everything rather than leaving views hidden.

(() => {
  "use strict";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  // ---- Cases: the sideways row on a phone (js/case-fig.js plays each card's figure) ----
  // Wired before the Motion check, so they work with reduced motion or without Motion too. From 641px the four cards sit in two columns and
  // nothing scrolls; below it they are one sideways row, which takes a focus stop and a name for it, a line of previous, dots, and next
  // under it, and Previous or Next moves to the neighboring card's own snap position (so a gap or card width that changes needs no number here)
  const rail = document.getElementById("cases");
  const sideways = () => !!rail && rail.scrollWidth > rail.clientWidth + 1;
  if (rail) {
    const cards = [...rail.querySelectorAll(".case")], n = cards.length;
    const ctl = document.querySelector(".case-ctl"), dots = ctl?.querySelector(".shots-dots");
    const phone = matchMedia("(max-width: 640px)");
    const snap = (card) => Math.max(0, Math.min(rail.scrollWidth - rail.clientWidth, card.offsetLeft - (parseFloat(getComputedStyle(rail).scrollPaddingInlineStart) || 0)));
    // The card at the row's start: the last one once the row can go no further, since it never reaches the start
    const at = () => {
      if (rail.scrollLeft >= rail.scrollWidth - rail.clientWidth - 1) return n - 1;
      return cards.reduce((best, c, i) => (Math.abs(snap(c) - rail.scrollLeft) < Math.abs(snap(cards[best]) - rail.scrollLeft) ? i : best), 0);
    };
    const go = (i) => rail.scrollTo({ left: snap(cards[i]), behavior: reduce.matches ? "auto" : "smooth" });
    const place = () => {
      if (phone.matches) { rail.tabIndex = 0; rail.setAttribute("aria-label", "Client work case studies, scroll sideways"); }
      else { rail.removeAttribute("tabindex"); rail.removeAttribute("aria-label"); }
      if (!ctl) return;
      const i = at(), prev = ctl.querySelector('[data-rail="-1"]'), next = ctl.querySelector('[data-rail="1"]');
      prev.disabled = i === 0; next.disabled = i === n - 1;
      [...dots.children].forEach((d, k) => { if (k === i) d.setAttribute("aria-current", "true"); else d.removeAttribute("aria-current"); });
    };
    if (ctl) {
      cards.forEach((c, i) => {
        const d = document.createElement("button");
        d.type = "button"; d.className = "shots-dot"; d.setAttribute("aria-label", `${c.querySelector("h3").textContent}, ${i + 1} of ${n}`);
        d.addEventListener("click", () => go(i));
        dots.append(d);
      });
      ctl.querySelectorAll("[data-rail]").forEach((b) => b.addEventListener("click", () => go(Math.max(0, Math.min(n - 1, at() + +b.dataset.rail)))));
      ctl.hidden = false;
    }
    let frame = 0;
    rail.addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); }, { passive: true });
    phone.addEventListener("change", place);
    new ResizeObserver(place).observe(rail);
    place();
  }
  // ---- Services: a link to one service marks its card for a moment (the link handler below brings it into sight) ----
  let svcMark = 0;
  function showService(card) {
    document.querySelectorAll(".svc.is-target").forEach((c) => c.classList.remove("is-target"));
    card.classList.add("is-target");
    clearTimeout(svcMark);
    svcMark = setTimeout(() => card.classList.remove("is-target"), 2600);
  }
  window.n1ShowService = showService;

  // ---- Folds open in place ----
  // Views start at their top (css/site.css), so a fold grows downward and nothing above it moves. The page stays where the
  // visitor is: opening a fold never scrolls back to the top of its view (it used to, when views centered their content)

  // ---- Case links: a link to one card lands on that card ----
  // Case links, such as the contact form's "a similar project", point at single cards (#case-home). Its
  // section comes into view, the row slides sideways to the card, the card is marked, and focus goes
  // to its open button, and its panel opens over it (js/cases.js). Each case link is a history entry: Back
  // closes the panel and returns to where the link was, and Forward comes back to the card. Opening the
  // page at #case-... takes the same route. Wired before the Motion check, like the arrows; when
  // Motion steers the page it swaps in its own eased moves for toView and toY below
  const native = () => (reduce.matches ? "auto" : "smooth");
  let toView = (view) => view.scrollIntoView({ block: "start", behavior: native() });
  let toY = (y) => scrollTo({ top: y, behavior: native() });
  const caseCard = (hash) => {
    const el = /^#case-[\w-]+$/.test(hash) && document.getElementById(hash.slice(1));
    return el && el.matches(".case") ? el : null;
  };

  // Marks the card and moves focus to its open button
  const barH = () => parseFloat(getComputedStyle(document.querySelector(".n1-bar") ?? document.body).height) || 64; // the top bar grows with the desktop scale
  function mark(card, focus) {
    document.querySelectorAll(".case.is-target").forEach((c) => c.classList.remove("is-target"));
    card.classList.add("is-target");
    if (focus) card.querySelector("[data-case]").focus({ preventScroll: true });
  }
  // On a phone the row slides sideways to the card, to the same place a snap would put it
  function slide(card, focus = true) {
    if (sideways()) {
      const pad = parseFloat(getComputedStyle(rail).scrollPaddingInlineStart) || 0;
      const left = rail.scrollLeft + card.getBoundingClientRect().left - rail.getBoundingClientRect().left - pad;
      rail.scrollTo({ left, behavior: native() });
    }
    mark(card, focus);
  }
  // Wider, all four cards are on the page, so the card only needs to come into sight below the bar, with some air
  const reveal = (card) => {
    if (sideways()) { toView(card.closest(".view")); slide(card); return; }
    const top = card.getBoundingClientRect().top, clear = barH() + 16;
    if (top < clear || card.getBoundingClientRect().bottom > innerHeight) toY(Math.max(0, scrollY + top - clear));
    mark(card, true);
  };
  // True while the page's own steered move is running (set by the steering below); a native smooth scroll is told by its position
  let steering = () => false;
  // Calls back once the page and the card row have stopped moving: still for 120ms, and no steered move running
  function whenStill(cb) {
    let at = [scrollY, rail ? rail.scrollLeft : 0], since = performance.now();
    const t0 = since;
    (function look() {
      const now = performance.now(), cur = [scrollY, rail ? rail.scrollLeft : 0];
      if (cur[0] !== at[0] || cur[1] !== at[1] || steering()) { at = cur; since = now; }
      if (now - since >= 120 || now - t0 > 2500) cb(); else requestAnimationFrame(look);
    })();
  }

  if (rail) {
    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const a = e.target.closest('a[href^="#case-"]'), card = a && caseCard(a.getAttribute("href"));
      if (!card) return;
      e.preventDefault();
      // The entry being left has already saved its spot (js/scroll-memory.js, or the memory below), for Back
      history.pushState({ card: card.id }, "", "#" + card.id);
      reveal(card);
      // js/cases.js opens the card's panel on top of it: from the card itself, once the page has come to its section, so a link from
      // another section (the landing's selected work) opens the card where it lives and closing returns to it there
      whenStill(() => document.dispatchEvent(new CustomEvent("n1:case", { detail: { id: card.id, grow: true } })));
    });
    // Back or Forward to a card's entry shows the card; any other entry is put back by the scroll memory
    addEventListener("popstate", () => requestAnimationFrame(() => {
      const card = caseCard(location.hash);
      if (card) reveal(card);
    }));
  }

  // Opened at #case-...: the slide and focus wait for load, because the browser's own jump to the
  // fragment, which also scrolls the row, clears focus as the page finishes loading
  const first = rail && caseCard(location.hash);
  const arrive = () => slide(first, !document.body.classList.contains("case-open")); // js/cases.js opens the panel for the address
  if (first) { if (document.readyState === "complete") arrive(); else addEventListener("load", arrive, { once: true }); }

  // Native scrolling stays in charge without Motion or with reduced motion
  const M = window.Motion;
  // Without steering (no Motion, or reduced motion) js/scroll-memory.js, loaded right after this script, remembers each history
  // entry's spot and shows the page; with steering, the memory below does and tells that script to stand aside
  if (!M || reduce.matches) return;
  window.__n1ScrollMemory = true;
  const { animate, stagger } = M;

  // Gesture feel and easing curves
  let HEADER = barH();
  addEventListener("resize", () => { HEADER = barH(); });
  const IDLE = 160;        // ms of quiet before the page may settle on a view edge
  const settleEase = [0.22, 1, 0.36, 1];
  const enterEase = [0.19, 1, 0.22, 1];

  // The hero counts as seen, so it never plays an entrance
  // Input pauses while the menu, a case study, or the white rabbit is open
  const root = document.documentElement;
  // Free pacing (html[data-pace], css/pace.css): the page scrolls like any page. No detent, no key steering, and nothing waits
  // hidden for an entrance; section links, folds, and the remembered spot work as before
  const free = root.dataset.pace !== undefined;
  root.classList.add("glide");
  if (!free) root.classList.add("motion-ready");
  try {
  const hero = document.querySelector(".hero");
  const views = [hero, ...document.querySelectorAll(".view")];
  const visited = new Set([hero]);
  const menu = document.getElementById("menu");
  let off = false; // reduced motion turned on mid-visit
  let forgetSaved = () => {}; // set where the position is remembered, further down
  const paused = () => off || !menu.hidden || document.body.classList.contains("case-open") || document.body.classList.contains("n1chat-open") || document.body.classList.contains("white-rabbit-on");
  // The ask neon1 window scrolls on its own; page steering never takes its wheel, touch, or keys
  const inChat = (node) => node instanceof Element && !!node.closest(".n1chat");
  // A box that scrolls on its own (the contact message, a long answer) keeps the wheel or finger while it
  // can still move that way; at its edge the page takes over (AS-03)
  function innerScrolls(node, dy) {
    for (let n = node instanceof Element ? node : null; n && n !== document.body && n !== root; n = n.parentElement) {
      if (n.scrollHeight <= n.clientHeight + 1) continue;
      const oy = getComputedStyle(n).overflowY;
      if (n.tagName !== "TEXTAREA" && oy !== "auto" && oy !== "scroll") continue;
      if (dy > 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0) return true;
    }
    return false;
  }

  // ---- Layout: where each view starts and how far it scrolls inside ----
  const vh = () => (window.visualViewport ? visualViewport.height : innerHeight);
  const maxY = () => root.scrollHeight - vh();
  const docTop = (el) => el.getBoundingClientRect().top + scrollY;

  // First and last scroll positions of view i, clamped to the page
  function range(i) {
    const top = i === 0 ? 0 : Math.round(docTop(views[i]) - HEADER);
    const next = i + 1 < views.length ? Math.round(docTop(views[i + 1])) : maxY() + vh(); // the bottom of a view ends where the next one begins, under no header
    return [Math.min(top, maxY()), Math.min(Math.max(top, next - vh()), maxY())];
  }

  // The last view that starts at or above y
  function indexAt(y) {
    let i = 0;
    for (let k = 0; k < views.length; k++) if (range(k)[0] <= y + 2) i = k;
    return i;
  }

  // ---- Entrances and fades ----
  // The heading first, then each piece that rises in order
  const parts = (v) => [v.querySelector("h2"), ...v.querySelectorAll(".reveal-on")].filter(Boolean);

  // A first visit plays the entrance once; later visits only fade the view in
  function enter(v) {
    if (free || v === hero) return;
    if (visited.has(v)) { animate(v, { opacity: 1 }, { duration: 0.5 }); return; }
    visited.add(v);
    v.style.opacity = "1";
    const [head, ...items] = parts(v);
    animate(head, { opacity: [0, 1] }, { duration: 0.6, ease: "easeOut" });
    if (items.length) {
      animate(items, { opacity: [0, 1], y: [14, 0] },
        { duration: 0.55, ease: enterEase, delay: stagger(Math.min(0.14, 1 / items.length), { startDelay: 0.45 }) });
    }
  }

  // Only views already seen fade with a pull, so unseen ones keep their entrance
  const setFade = (v, t) => { if (!free && v && v !== hero && visited.has(v)) v.style.opacity = t.toFixed(3); };

  // ---- State ----
  let y = scrollY, target = scrollY; // rendered and wanted scroll positions
  let pull = 0, pullDir = 0, pullIndex = 0, pullBase = 0;
  let settling = null, detenting = false; // detenting: the settle is a detent after a native scroll, which a touch cuts short
  steering = () => !!settling;
  let lastInput = 0, blockUntilIdle = false;

  // Eases the page toward the target every frame, except while a settle runs
  // The loop stops once the page is at rest, and input wakes it, so a still page costs nothing
  let looping = false;
  function render() {
    if (!settling) {
      const d = target - y;
      y = Math.abs(d) < 0.5 ? target : y + d * 0.2;
      if (Math.abs(y - scrollY) >= 1) scrollTo(0, y);
      if (y === target) { looping = false; return; }
    }
    requestAnimationFrame(render);
  }
  const wake = () => { if (!looping) { looping = true; requestAnimationFrame(render); } };

  // Settles into view i with one eased scroll, fading the old view out
  // The new view enters once most of the distance is covered
  function goTo(i, opts = {}) {
    i = Math.max(0, Math.min(views.length - 1, i));
    const from = pullDir ? pullIndex : indexAt(y);
    const [top, bottom] = range(i);
    // Coming back up lands at the end of a tall view; End goes to the very bottom; Back to a remembered
    // spot (opts.y) lands there, kept inside the view
    const dest = free ? Math.max(0, Math.min(maxY(), opts.y ?? (opts.end ? maxY() : top)))
      : opts.y !== undefined ? Math.max(top, Math.min(bottom, opts.y)) : opts.end ? bottom : !opts.link && i < from ? bottom : top;
    if (settling) settling.stop();
    const fromView = views[from], toView = views[i];
    pull = 0; pullDir = 0;
    const distance = Math.abs(dest - y);
    const duration = opts.detent ? Math.min(0.5, 0.24 + distance / 2800) : Math.min(1.25, 0.7 + distance / 4000);
    if (!free && fromView !== toView && fromView !== hero && visited.has(fromView)) animate(fromView, { opacity: 0 }, { duration: duration * 0.6 });
    let entered = false;
    blockUntilIdle = true;
    detenting = !!opts.detent;
    settling = animate(y, dest, {
      duration, ease: settleEase,
      onUpdate: (v) => {
        y = target = v; scrollTo(0, v);
        if (!entered && Math.abs(v - dest) < distance * 0.4) { entered = true; enter(toView); }
      },
      onComplete: () => {
        settling = null; detenting = false; y = target = dest;
        if (!entered) enter(toView);
        if (performance.now() - lastInput > IDLE) blockUntilIdle = false; // nothing left to swallow
      },
    });
  }

  // A gesture that ends short of the threshold springs back
  function release() {
    if (!pullDir) return;
    wake();
    target = pullBase;
    setFade(views[pullIndex], 1);
    setFade(views[pullIndex + pullDir], 0);
    pull = 0; pullDir = 0;
  }

  // ---- Folds: eased open and close, and the view makes room ----
  // A fold (the public code groups, the questions, the contact form) opens with its height eased from the
  // label to the full content, and closes the same way back. On the first fold opened in a view, the
  // view glides from centered to its top, so its heading sits just under the bar with the usual spacing
  // and the opened content runs down from there. A view taller than the screen then scrolls inside
  // itself first, and only past its bottom edge does the pull to the next view begin. Closing the last
  // open fold glides the view back to centered. Input waits while a fold moves (folding)
  let folding = 0;
  // A fold's length and curve come from the shared motion tokens (--t-open, --ease-open in shared/neon1.css), so the
  // arrow's turn, which the stylesheet times, ends on the same frame as the fold
  const token = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const FOLD_TIME = parseFloat(token("--t-open")) || 0.6;
  const foldEase = (token("--ease-open").match(/[\d.]+/g) || [0.25, 0.8, 0.25, 1]).map(Number);
  const TOP_GAP = 28; // the view's spacing above its heading once it sits at the top
  const viewOf = (d) => d.closest(".view");
  // A fold in motion is turned round by the next press, from the height it has reached, so no press is dropped: its panel and arrow
  // head back together, as the Knowledge Center's folds do (js/fold.js). `moving` holds each fold's runs, direction, and the entry
  // that retires the runs a later press has replaced (a cancelled run still reports finished)
  const moving = new Map();
  function toggleFold(d) {
    const v = viewOf(d), i = views.indexOf(v);
    const was = moving.get(d);
    const opening = was ? !was.opening : !d.open;
    // A fold may set its own length (the contact form's, which is tall, moves slower); the stylesheet times its arrow on the same value
    const own = parseFloat(getComputedStyle(d).getPropertyValue("--t-open")), T = Number.isNaN(own) ? FOLD_TIME : own;
    const s = d.querySelector(":scope > summary");
    const h0 = d.getBoundingClientRect().height; // where it is now, partway if it was moving
    if (was) was.runs.forEach((r) => r.cancel()); // before or after measuring h0 matters: a cancelled run restores its first value
    const entry = { opening, runs: [] };
    moving.set(d, entry);
    folding = moving.size;
    const done = () => {
      if (moving.get(d) !== entry) return;
      moving.delete(d);
      folding = moving.size;
      y = target = scrollY;
    };
    d.style.overflow = "hidden";
    if (opening) {
      d.classList.remove("closing"); // a turn back from closing: the arrow heads for open again at once
      d.style.height = "";
      d.open = true;
      const h1 = d.getBoundingClientRect().height;
      d.style.height = `${h0}px`;
      entry.runs.push(animate(d, { height: [`${h0}px`, `${h1}px`] }, { duration: T, ease: foldEase }));
      // data-focus-label: the page glides, in the fold's own time and curve, until the label sits under the bar with the
      // usual spacing and the form runs down from it, from wherever the visitor was, even at the bottom of the view
      if (d.hasAttribute("data-focus-label")) {
        // Where the label will be once the fold is open
        const labelY = s.getBoundingClientRect().top + scrollY;
        const finalMax = maxY() + (h1 - h0);
        // The space above the label (under the bar) equals the space between the label and the form's first field
        const first = s.nextElementSibling, below = first ? first.getBoundingClientRect().top - s.getBoundingClientRect().bottom : TOP_GAP;
        // On a short window the space shrinks (down to 12px) so the form's send button stays in view with the label under the bar
        const room = innerHeight - HEADER - h1 - 12;
        const gap = Math.max(12, Math.min(96, Math.round(below), Math.floor(room)));
        const dest = Math.max(range(i)[0], Math.min(finalMax, Math.round(labelY - HEADER - gap)));
        if (Math.abs(scrollY - dest) > 2) entry.runs.push(animate(scrollY, dest, { duration: T, ease: foldEase, onUpdate: (p) => scrollTo(0, p) }));
      }
      Promise.all(entry.runs.map((r) => r.finished ?? r)).then(() => {
        if (moving.get(d) !== entry) return;
        d.style.height = d.style.overflow = "";
        // An opened fold's label stays in view: if it sits under the bar, the page eases to it
        const r = s.getBoundingClientRect();
        if (r.top < HEADER + 8) goTo(i, { y: scrollY + r.top - HEADER - TOP_GAP });
        done();
      }, done);
    } else {
      d.classList.add("closing"); // the arrow turns back now, not when the fold has finished shrinking
      d.style.height = `${h0}px`;
      const h1 = s.getBoundingClientRect().height + (parseFloat(getComputedStyle(d).paddingTop) || 0) + (parseFloat(getComputedStyle(d).paddingBottom) || 0);
      entry.runs.push(animate(d, { height: [`${h0}px`, `${h1}px`] }, { duration: T * 0.85, ease: foldEase }));
      Promise.all(entry.runs.map((r) => r.finished ?? r)).then(() => {
        if (moving.get(d) !== entry) return;
        d.open = false;
        d.classList.remove("closing");
        d.style.height = d.style.overflow = "";
        done();
      }, done);
    }
  }
  // A page script (js/contact.js) opens or closes a fold to match the address, with the same eased move as a press
  window.n1Fold = (d, open) => { if (off) d.open = open; else if ((moving.get(d) ? moving.get(d).opening : d.open) !== open) toggleFold(d); };
  // Clicks, Enter, and Space all arrive as a click on the summary; the browser's own instant toggle is
  // replaced by the eased one
  document.addEventListener("click", (e) => {
    const s = e.target instanceof Element && e.target.closest("summary");
    const d = s && s.parentElement;
    if (!d || d.tagName !== "DETAILS" || !viewOf(d) || off || e.defaultPrevented) return;
    e.preventDefault();
    toggleFold(d);
  });

  // A wheel during a link's glide takes the page back at once (free pacing)
  addEventListener("wheel", () => { if (free && settling) { settling.stop(); settling = null; blockUntilIdle = false; sync(); } }, { passive: true });

  // ---- Wheel and trackpad ----
  // Left to the browser, like a finger: a notch, a trackpad flick, and its momentum scroll natively, however far they carry. The
  // detent below (rest()) settles on the nearest view edge once the scroll has stopped, so a strong flick can run through several
  // views, a soft one can cross an edge and fall back, and none rests between two views

  // ---- Touch ----
  // A finger and its flick belong to the browser: the page scrolls natively, with the platform's own momentum (iOS's included),
  // rubber band, and stop-on-touch, as any page does. Steering the finger (preventDefault on touchmove) lost all of that. What stays
  // is the detent: once the scroll has come to rest, rest() below settles on the nearest view edge, so a flick can carry across several
  // views and still never rest between two. Touching again during the settle takes the page back (see rest())

  // ---- Keyboard and links ----
  // Arrows and paging scroll inside a tall view, then move on at its edge
  // Form fields keep their keys, and Space still presses buttons and links
  addEventListener("keydown", (e) => {
    if (free || e.altKey || e.ctrlKey || e.metaKey || paused() || settling || inChat(document.activeElement)) return;
    const tag = document.activeElement.tagName;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
    if (e.key === " " && /^(BUTTON|A|SUMMARY)$/.test(tag)) return;
    const i = indexAt(target), [top, bottom] = range(i);
    const down = ["ArrowDown", "PageDown"].includes(e.key) || (e.key === " " && !e.shiftKey);
    const up = ["ArrowUp", "PageUp"].includes(e.key) || (e.key === " " && e.shiftKey);
    if (down || up) {
      e.preventDefault();
      wake();
      const step = e.key.startsWith("Arrow") ? 80 : vh() * 0.85;
      if (down && target < bottom - 1) target = Math.min(bottom, target + step);
      else if (up && target > top + 1) target = Math.max(top, target - step);
      else goTo(i + (down ? 1 : -1));
    } else if (e.key === "Home") { e.preventDefault(); goTo(0, { link: true }); }
    else if (e.key === "End") { e.preventDefault(); goTo(views.length - 1, { end: true }); }
  });

  // In-page links settle at the top of their view, closing the menu first. A link with data-view
  // (the logo, and the top bar's Contact, real links to neon1.tech) springs to that view instead of reloading
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; // case links route above
    const a = e.target.closest('a[href^="#"], a[data-view]');
    if (!a || off) return;
    // A section link may carry a query (#contact?message=1); the section is what comes before it
    const id = a.dataset.view || a.getAttribute("href").slice(1).split("?")[0];
    const el = document.getElementById(id);
    const v = el && (el.closest(".view") || el.closest(".hero") || (el.id === "top" ? hero : null));
    const i = views.indexOf(v);
    if (i < 0) return;
    e.preventDefault();
    // The menu's own click handler starts its fade before this document handler runs; don't restart that close
    if (!menu.hidden && !menu.classList.contains("closing")) document.getElementById("menuBtn").click();
    // Every section link puts its #section in the address, so the view can be shared; only the logo goes home to "/".
    // The top bar's Contact link points at /#contact so it also works from other pages, which is why it carries data-view
    // Each is a new history entry, so Back returns to where the link was pressed: the entry being left keeps its spot first. A link to
    // the place the page already stands at (the same address, resting on that section's top) replaces instead, so it adds nothing
    const url = a.dataset.view === "top" ? "/" : a.dataset.view ? "#" + id : a.getAttribute("href");
    const sameAddress = location.pathname + location.search + location.hash === location.pathname + location.search + (url === "/" ? "" : url);
    // An address the page wrote on its own (js/page.js) isn't somewhere the reader went, so it doesn't count as the place
    if (sameAddress && window.n1AutoAddress !== location.hash && Math.abs(scrollY - range(i)[0]) <= 2) history.replaceState(history.state, "", url);
    else { keepSpot(); history.pushState(null, "", url); }
    forgetSaved(); // the entry just made has no record yet: save where it ends up, even if that is where the last save was
    // A link to one service marks its card. A card too far down a phone's single column to show from the section's top is centered instead
    let spot;
    if (el.classList.contains("svc")) {
      showService(el);
      const r = el.getBoundingClientRect(), top = r.top + scrollY;
      if (top + r.height > range(i)[0] + innerHeight) spot = top - (innerHeight - r.height) / 2;
    }
    goTo(i, spot === undefined ? { link: true } : { link: true, y: spot });
    // Keyboard focus follows the view, so the next Tab continues inside it (AS-02), from a contact link in a service
    // panel too (RC-C1); the logo keeps its own
    if (a.dataset.view !== "top") window.n1focus?.(id);
  });

  // ---- Keyboard focus: Tab and Shift+Tab ----
  // Focus moving into a section shows it at once (an entrance still waiting would leave the focused
  // control invisible) and settles the page so the control is in view below the bar, with the same
  // eased move as scrolling. Within a tall section only the smallest move that shows the control is made
  // Only focus moved by Tab counts; a click, a script (a case card's button), or Back leaves the page be
  let tabAt = -1e9;
  addEventListener("keydown", (e) => { if (e.key === "Tab") tabAt = performance.now(); }, true);
  document.addEventListener("focusin", (e) => {
    const t = e.target;
    if (free || off || performance.now() - tabAt > 600 || !(t instanceof Element) || t.closest("header, .menu, .n1chat, .case-panel, .skip")) return;
    const v = t.closest(".view, .hero"), i = views.indexOf(v);
    if (i < 0) return;
    if (v !== hero) {
      visited.add(v);
      v.style.opacity = "1";
      parts(v).forEach((el) => { el.style.opacity = "1"; el.style.transform = "none"; });
    }
    // Positions come from where the page is drawn right now (the browser may already have scrolled to it)
    const [top, bottom] = range(i), r = t.getBoundingClientRect();
    const elTop = scrollY + r.top, elBottom = elTop + r.height;
    let dest = indexAt(scrollY) === i ? scrollY : top;
    if (elBottom > dest + vh() - 16) dest = elBottom - vh() + 32;
    if (elTop < dest + HEADER + 8) dest = elTop - HEADER - 16;
    dest = Math.max(top, Math.min(bottom, dest));
    if (Math.abs(dest - scrollY) > 2) goTo(i, { y: dest });
  });

  // ---- Keep in step with scrolls the page didn't start (focus, find in page) ----
  function sync() {
    y = target = scrollY;
    const v = views[indexAt(y)];
    if (!visited.has(v)) enter(v);
    else v.style.opacity = "1";
  }
  // Views on screen during a native scroll show themselves as they arrive: a first visit plays its entrance, and one faded out by an
  // earlier settle comes back, so a flick across several views never passes a blank one
  function showVisible() {
    if (free) return;
    for (const v of views) {
      if (v === hero) continue;
      const r = v.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= vh()) continue;
      if (!visited.has(v)) enter(v);
      else if (v.style.opacity !== "1") v.style.opacity = "1";
    }
  }
  addEventListener("scroll", () => {
    // A scroll the landing did not start (a tap on the browser's top bar, a script), after the first moments, is the visitor's: the landing stands down
    if (!putting && performance.now() - shownAt0 > 1500) touched = true;
    if (!settling && !pullDir && !landing()) showVisible();
    // Opened at a #section: the browser's own jump to it, which can come late, is put back on the view's top
    if (landing()) { land(); return; }
    if (!settling && !pullDir && Math.abs(scrollY - y) > 2) sync();
  }, { passive: true });

  // The chat window pins the page while it is open on a narrow screen (shared/chat.js). When it lets go, the
  // steering starts again from wherever the page is: no settle, pull, or swallowed momentum left over
  addEventListener("n1chat-pin", () => {
    if (document.body.classList.contains("n1chat-open")) return;
    if (settling) { settling.stop(); settling = null; }
    if (pullDir) release();
    pull = 0; pullDir = 0; blockUntilIdle = false; fingers = 0;
    sync();
    rest(300);
  });

  // A resize keeps the position inside the current view
  addEventListener("resize", () => {
    if (settling) return;
    if (free) { target = y = scrollY; return; }
    // The browser may have moved the page since the last scroll event was handled (a tap on the status bar scrolls to the top while the toolbar
    // changes the window's height, so this resize can come first): the page is where it is drawn, not where the steering last put it, or
    // it would be put back in the view it was leaving
    if (!pullDir && Math.abs(scrollY - y) > 2) y = target = scrollY;
    const [top, bottom] = range(indexAt(target));
    target = y = Math.max(top, Math.min(bottom, target));
    rest();
  });

  // ---- Never rest between two views ----
  // Something other than the page's own steering can leave the scroll between views: iOS scrolling a focused
  // field into sight above the keyboard, the toolbar growing back after the keyboard closes, or a restored
  // position. The page waits until that is over (no finger down, no settle, no pull, and no keyboard open
  // over the chat), then eases to the nearer edge: the bottom of the view above or the top of the one below
  let fingers = 0, restTimer = 0;
  addEventListener("touchstart", (e) => {
    fingers = e.touches.length;
    // A finger down in the middle of a detent takes the page back, so a pull back or a new flick starts from where it is
    if (settling && (detenting || free)) { settling.stop(); settling = null; detenting = false; blockUntilIdle = false; sync(); }
  }, { passive: true, capture: true });
  addEventListener("touchend", (e) => { fingers = e.touches.length; rest(); }, { passive: true, capture: true });
  addEventListener("touchcancel", () => { fingers = 0; rest(); }, { passive: true, capture: true });
  const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !/^(checkbox|radio|button|submit|reset|file|range|color|image)$/.test(a.type || ""); };
  function rest(wait = 160) {
    if (free) return;
    clearTimeout(restTimer);
    restTimer = setTimeout(function check() {
      if (off || !menu.hidden || document.body.classList.contains("case-open") || document.body.classList.contains("n1chat-open") || document.body.classList.contains("white-rabbit-on")) return;
      if (settling || folding || pullDir || fingers || typing() || performance.now() - lastInput < IDLE) { restTimer = setTimeout(check, 200); return; }
      const at = scrollY;
      const i = indexAt(at), [, bottom] = range(i);
      if (at <= bottom + 2 || i === views.length - 1) return; // inside a view
      const nextTop = range(i + 1)[0];
      // The pointer leans with the travel: a scroll still heading down takes the next view from 12% of the way across the gap, one
      // heading up gives it up from 88%, and one with no direction splits the gap evenly. So the page settles the way it was going and
      // only turns back when it stopped almost on the edge it left; a flick that slowed in the gap never jumps back against its travel
      const share = (at - bottom) / Math.max(1, nextTop - bottom), lean = travel > 0 ? 0.12 : travel < 0 ? 0.88 : 0.5;
      const forwards = share >= lean;
      goTo(forwards ? i + 1 : i, { y: forwards ? nextTop : bottom, detent: true });
    }, wait);
  }
  // How fast and which way the page is travelling, so the detent can lean with it and catch a scroll that has slowed
  let travel = 0, speed = 0, seenAt = scrollY, seenTime = performance.now();
  addEventListener("scroll", () => {
    const now = performance.now(), dy = scrollY - seenAt;
    speed = Math.abs(dy) / Math.max(1, now - seenTime);
    if (dy) travel = Math.sign(dy);
    seenAt = scrollY; seenTime = now;
    // Slowed to a crawl (under 0.3px/ms), the pointer engages at once instead of waiting for the scroll to stop
    rest(speed < 0.3 ? 70 : 160);
  }, { passive: true });
  addEventListener("focusout", () => rest(400));
  addEventListener("pageshow", () => rest());
  if (window.visualViewport) visualViewport.addEventListener("resize", () => rest(300));
  // Closing a window or menu leaves the page where it was: check once the close has played
  document.addEventListener("click", () => rest(500), true);

  // Case links settle like section links, and Back eases to the remembered spot; once reduced motion
  // takes over mid-visit (off), the native moves above come back
  const nativeView = toView, nativeY = toY;
  toView = (view) => (off ? nativeView(view) : goTo(views.indexOf(view), { link: true }));
  toY = (y) => (off ? nativeY(y) : goTo(indexAt(y), { y }));

  // Opened with a section link, or a case link's card: land on that view once fonts and layout settle
  const start = views.indexOf(first ? first.closest(".view") : document.getElementById(decodeURIComponent(location.hash.slice(1)).split("?")[0]));
  history.scrollRestoration = "manual";

  // Where this history entry was last scrolled, kept under the entry's id (window.n1Entry, js/theme.js), so Back, Forward and
  // reload return to the exact spot however the visitor got there (menu link, wheel, keys, touch, scrollbar), and a new link opens
  // at its top or its #section. It is stored as a view plus the distance inside it, which survives font and layout shifts better
  // than raw pixels. The entry in hand is kept here: Safari already points history.state at the page being returned to when the
  // page being left gets its pagehide
  let here = window.n1Entry ? n1Entry.id() : null;
  const spotNow = () => { const m = window.n1Entry && n1Entry.get(here); return m && typeof m.i === "number" ? m : null; };
  const memo = spotNow();
  const memoAt = memo ? (memo.v ? views.findIndex((v) => v.id === memo.v) : memo.i) : -1;
  const aimAt = memo && memoAt >= 0 && (memoAt > 0 || memo.dy > 2) ? memoAt : -1;
  // The scroll position to land on: the remembered spot, else the top of the linked view
  const aim = () => (aimAt >= 0 ? Math.min(range(aimAt)[0] + memo.dy, maxY()) : range(start)[0]);
  const wantsLanding = aimAt >= 0 || start > 0;

  // Fonts can change heights after the first paint, so land again until the visitor scrolls
  // The first few seconds of a visit opened at a #section or restored, until the visitor scrolls, clicks, or types
  const shownAt0 = performance.now();
  let touched = false, putting = 0;
  for (const ev of ["pointerdown", "keydown", "touchstart", "wheel", "popstate", "hashchange"]) addEventListener(ev, () => { touched = true; }, { capture: true, once: true });
  const landing = () => wantsLanding && !lastInput && !touched && !settling && performance.now() < 4000 && Math.abs(scrollY - aim()) > 2;
  // A tap on the top bar can fall while a put below is in flight, and its scroll event is then taken for the page's own. So once the
  // load has been landed, a page found at the very top after being left lower down was moved by the visitor, and both ways of putting stand down
  let loaded = false, left = 0;
  const tapped = () => { if (loaded && performance.now() - shownAt > 1500 && scrollY <= 2 && left > 2) { hands = false; touched = true; } return touched; };
  const put = (y) => { putting++; scrollTo(0, y); sync(); left = scrollY; setTimeout(() => { putting--; }, 120); };
  const land = () => { if (wantsLanding && !lastInput && !tapped() && !settling) put(aim()); };
  land();
  // The layout can still move in the first moments (fonts, images, entrances) while the page's total size stays the same, which the
  // observer below never hears; so the landing is repeated every frame for the first two seconds, until the visitor touches the page
  (function settleLanding() { land(); if (performance.now() < 2000) requestAnimationFrame(settleLanding); })();

  // ---- Coming back to the page: the remembered view, else the linked #section, is the truth ----
  // Some browsers (DuckDuckGo and Safari on iOS among them) show the page from their cache, reset or restore the scroll after
  // load, or shift the layout as the toolbar settles. For the first seconds after the page is shown, until the visitor touches it,
  // a page resting on any other view than the remembered one (this entry's saved spot, else the section named in the address) is
  // put back on that view's remembered spot
  let hands = true, shownAt = performance.now();
  for (const ev of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(ev, () => { hands = false; }, { capture: true, passive: true });
  // A scroll this did not start (a tap on the browser's top bar, a script, a key) is the visitor's or the browser's to make: after the page has settled for a moment, it stands down for good.
  // Its own puts are marked, and the browser's first moves after the page is shown (a reset or restore) are the ones it is here to undo
  // Once the load has been landed, such a scroll ends the landing too, or the page growing later (a picture or font arriving) would pull it back
  addEventListener("scroll", () => { if (hands && !putting && performance.now() - shownAt > 1500) { hands = false; if (loaded) touched = true; } }, { passive: true });
  const expected = () => {
    const m = spotNow(), i = m ? (m.v ? views.findIndex((v) => v.id === m.v) : m.i) : -1;
    if (m && i >= 0 && (i > 0 || m.dy > 2)) return { i, y: Math.min(range(i)[0] + m.dy, maxY()) };
    const el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)).split("?")[0]);
    const j = views.indexOf(el && el.closest ? el.closest(".view") : null);
    return j > 0 ? { i: j, y: range(j)[0] } : null;
  };
  const settleBack = () => {
    tapped();
    if (!hands || off || settling || pullDir || fingers || performance.now() - shownAt > 4000) return;
    if (document.body.classList.contains("case-open") || document.body.classList.contains("n1chat-open")) return;
    const e = expected();
    if (e && indexAt(scrollY) !== e.i) put(e.y);
  };
  addEventListener("pageshow", (ev) => {
    if (ev.persisted && window.n1Entry) here = n1Entry.id(); // shown again from the browser's cache: the same as coming back
    hands = true; shownAt = performance.now();
    requestAnimationFrame(() => requestAnimationFrame(settleBack));
    for (const t of [200, 600, 1500, 3000]) setTimeout(settleBack, t);
  });
  // A resize can arrive before the scroll event of the browser's own move to the top (the toolbar changes as it scrolls), so a page
  // that stands somewhere the scroll events haven't reported yet was moved the same way, and this stands down then too
  addEventListener("resize", () => { if (hands && !putting && performance.now() - shownAt > 1500 && Math.abs(scrollY - seenY) > 2) { hands = false; touched = true; } settleBack(); });
  if (document.fonts) document.fonts.ready.then(settleBack);

  // Remember the position: once the page rests, when it is hidden or left, and just before a link is followed
  // A page being left can change shape under the same scroll (a phone's toolbar and the visible height shift as the next page starts
  // to load, which moves every view's top), so leaving only saves a scroll the rest save has not stored yet, taken from the last
  // scroll seen; a position unchanged since the last save keeps that save, measured while the page stood still
  let lastSaved = "", lastSavedY = NaN, seenY = scrollY;
  const spotAt = (at) => { const i = indexAt(at), v = views[i]; return { v: v.id || "", i, dy: Math.max(0, Math.round(at - range(i)[0])), y: Math.round(at) }; };
  function remember(leaving) {
    // Until the visitor has moved, a restored or linked page is still landing: keep the older memory. Only the visitor's own input
    // ends that, not a scroll or popstate the browser makes while showing the page (iOS can do both)
    if (wantsLanding && !lastInput && !touched && performance.now() < 4000) return;
    if (hands && performance.now() - shownAt < 4000 && expected()) return;
    if (!window.n1Entry || document.body.classList.contains("case-open") || document.body.classList.contains("n1chat-open") || off) return;
    if (leaving && Math.abs(seenY - lastSavedY) <= 2) return;
    // Leaving a page that stands where its remembered spot was written: the spot stays as written, since the views' layout as the page
    // unloads can differ from the one the spot was measured in, and a new measurement there would move it (a reload read it back 144px low)
    const kept = window.n1Entry && n1Entry.get(here);
    if (leaving && kept && typeof kept.y === "number" && Math.abs(seenY - kept.y) <= 2) return;
    const at = leaving ? seenY : scrollY, pos = spotAt(at);
    const key = here + "|" + pos.v + "|" + pos.i + "|" + pos.dy;
    if (key === lastSaved) return;
    n1Entry.set(here, pos);
    lastSaved = key; lastSavedY = at;
  }
  let rememberTimer = 0;
  addEventListener("scroll", () => { seenY = scrollY; clearTimeout(rememberTimer); rememberTimer = setTimeout(remember, 250); }, { passive: true });
  addEventListener("pagehide", () => remember(true));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") remember(true); });
  // Pressed, before the next page starts to load: the page still stands as the visitor saw it
  const keepSpot = () => {
    if (!window.n1Entry || document.body.classList.contains("case-open") || document.body.classList.contains("n1chat-open") || off) return;
    n1Entry.set(here, spotAt(scrollY));
  };
  window.n1KeepSpot = keepSpot;
  for (const ev of ["pointerdown", "click"]) document.addEventListener(ev, (e) => { if (e.target.closest && e.target.closest("a[href]")) keepSpot(); }, true);
  document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("a[href]")) { seenY = scrollY; lastSaved = ""; } }, true);
  // Another entry of this page (a case link's card, pushed above): follow it, and coming back to one with a spot puts that spot back
  // (a panel or the screenshot viewer pushes a copy of the entry in hand: the same id, so nothing changes and the pending save stays)
  const follow = () => { const id = window.n1Entry ? n1Entry.id() : null; if (id && id === here) return false; clearTimeout(rememberTimer); lastSaved = ""; lastSavedY = NaN; here = id; return true; };
  addEventListener("n1:entry", follow);
  addEventListener("popstate", () => {
    if (!follow()) return; // the same entry: the visitor hasn't moved
    if (caseCard(location.hash)) return; // the card's own entry: the rail shows it
    const m = spotNow(), i = m ? (m.v ? views.findIndex((v) => v.id === m.v) : m.i) : -1;
    if (i < 0) { toHash(); return; }
    // Already there (a browser that restored it, or a stray popstate): a settle of no distance would never finish
    const to = Math.min(range(i)[0] + m.dy, maxY());
    if (Math.abs(scrollY - to) > 2) goTo(i, { y: to });
  });
  // An entry left before its spot was stored (Back pressed while the link's own scroll was still playing) has no memory, and the page
  // keeps scrolling by hand, so Forward to it stayed at the top in WebKit: the address names the section, so the view's top is the spot
  const toHash = () => {
    const el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)).split("?")[0]);
    const j = views.indexOf(el && el.closest ? el.closest(".view") : null);
    if (j > 0 && indexAt(scrollY) !== j) goTo(j, { link: true });
  };
  addEventListener("hashchange", () => { if (!spotNow()) toHash(); });
  // A section link clears the entry's memory (below), so the next rest saves again even at an unchanged spot
  forgetSaved = () => { lastSaved = ""; lastSavedY = NaN; clearTimeout(rememberTimer); rememberTimer = setTimeout(remember, 700); };

  // The page may show itself now: viewport.js held it as blank paper while it waited to land on the section
  const arrived = () => document.documentElement.classList.remove("arriving");
  // Landing is a single scroll, so the page shows itself two frames after it; a later correction (fonts, the load event) moves it by a few pixels at most
  if (!wantsLanding) arrived(); else requestAnimationFrame(() => requestAnimationFrame(arrived));
  // The browser's own jump to the #fragment can run after load and land 72px low, so land once more after it
  addEventListener("load", () => { land(); requestAnimationFrame(() => setTimeout(() => { land(); arrived(); loaded = true; }, 0)); });
  if (document.fonts) document.fonts.ready.then(land);
  if (window.ResizeObserver) new ResizeObserver(land).observe(document.body);

  // Reduced motion turned on mid-visit: stop steering, show every view, and scroll natively
  reduce.addEventListener("change", (e) => {
    if (!e.matches || off) return;
    off = true;
    if (settling) settling.stop();
    root.classList.remove("motion-ready", "glide");
    views.forEach((v) => { v.style.opacity = ""; parts(v).forEach((el) => { el.style.opacity = ""; el.style.transform = ""; }); });
  });

  // Start in step with the current position; the render loop runs only while the page moves
  sync();
  rest(600);
  } catch (err) {
    // Fail open: native scrolling, every view visible
    root.classList.remove("motion-ready", "glide");
    throw err;
  }
})();
