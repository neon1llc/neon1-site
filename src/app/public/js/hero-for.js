// src/app/public/js/hero-for.js - The landing's "engineering for" line: its last word turns through the people neon1 works for and stops on "you",
// where a line opens to say what you need. A scroll speeds the words up and they slow back down on their own (a velocity with decay, no library).
// Enter on the line takes the words to the contact form's message, scrolled to and focused. Reduced motion shows "you" and the line at once.
(() => {
  const line = document.querySelector(".pitch-for"), wrap = document.getElementById("pitchAskWrap"), ask = document.getElementById("pitchAsk"), input = document.getElementById("pitchAskIn");
  if (!line || !wrap || !ask || !input) return;
  const words = [...line.querySelectorAll(".pf-w")], last = words.length - 1;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  // The box to say what you need is closed (no height) until the words stop on "you", then it grows downward, eased
  const open = () => { wrap.classList.add("is-open"); line.classList.add("landed"); };
  // The words are spokes of a wheel whose centre is left of them. c is the word at the line: its spoke is level, the one after lies STEP degrees below, the one before
  // STEP above (a counterclockwise turn brings the next one up into line). A word dwells level for most of its turn, then the wheel turns to the next; the
  // neighbors are faded to NEAR, the ones beyond to nothing
  const STEP = 13, NEAR = 0.32, DWELL = 0.5;
  const ease = (f) => { const t = Math.max(0, Math.min(1, (f - DWELL) / (1 - DWELL))); return t * t * (3 - 2 * t); };
  const show = (p) => {
    const k = Math.min(last, Math.floor(p)), c = p >= last ? last : k + ease(p - k);
    words.forEach((w, i) => {
      const d = i - c, a = Math.abs(d);
      const o = a <= 1 ? 1 - (1 - NEAR) * a : Math.max(0, NEAR * (1.5 - a) / 0.5);
      w.style.opacity = String(+o.toFixed(3));
      w.style.transform = `rotate(${(d * STEP).toFixed(2)}deg)`;
    });
  };

  // When the drum can't sit beside "engineering for" it wraps to a line of its own, and its neighbors would lie across that line: give it room above and below
  const lead = line.querySelector(".pf-lead"), slot = line.querySelector(".pf-drum");
  const fit = () => line.classList.toggle("wrapped", slot.offsetTop > lead.offsetTop + lead.offsetHeight / 2);
  fit();
  addEventListener("resize", fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

  if (reduce.matches) { words.forEach((w, i) => { w.style.opacity = i === last ? "1" : "0"; }); open(); }
  else {
    line.classList.add("turning");
    const BASE = 1 / 1.5;          // words a second on their own
    const MAX = 7;                 // and at the fastest, with a scroll behind it
    let p = 0, boost = 0, t0 = 0, y = scrollY, done = false, raf = 0;
    show(p);
    // Scrolling by any means (wheel, touch, keys, bar) adds speed; it decays on its own, so a flick coasts and settles
    addEventListener("scroll", () => { const d = Math.abs(scrollY - y); y = scrollY; boost = Math.min(MAX, boost + d * 0.012); }, { passive: true });
    const stop = () => { done = true; cancelAnimationFrame(raf); p = last; show(p); open(); };
    const step = (t) => {
      const dt = Math.min(0.1, (t - (t0 || t)) / 1000);
      t0 = t;
      boost *= Math.exp(-dt / 0.6);
      p = Math.min(last, p + dt * (BASE + boost));
      show(p);
      if (p >= last) { done = true; open(); return; }
      raf = requestAnimationFrame(step);
    };
    // A person who reaches the box first stops the wheel on "you"
    ask.addEventListener("focusin", () => { if (!done) stop(); });
    // Waits for the first paint so the first word is seen from its start
    requestAnimationFrame(() => { raf = requestAnimationFrame(step); });
    reduce.addEventListener("change", () => { if (reduce.matches && !done) stop(); });
  }

  // Enter: the words go to the contact form's message, and the page scrolls there by its own way (a section link, with its history entry)
  ask.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    const link = document.querySelector('a[data-view="contact"]');
    const msg = document.querySelector('#cform textarea[name="today"]');
    if (text && msg) { msg.value = text; msg.dispatchEvent(new Event("input", { bubbles: true })); }
    if (link) link.click(); else location.hash = "#contact";
    // The section link took one step in history. The form's own open adds another, so it opens without one: the address is replaced
    // with the form's, the page is told, and the one Back that follows returns to the hero
    const sec = document.getElementById("contact"), began = performance.now();
    let rest = 0, prev = NaN;
    const focusMsg = () => {
      if (!msg) return;
      const fold = document.getElementById("cfold");
      if (fold && !fold.open) { history.replaceState(history.state, "", "#contact?message=1"); dispatchEvent(new Event("n1:entry")); }
      setTimeout(place, 450); setTimeout(place, 1100);
    };
    // The label and the field both sit in the room the keyboard leaves, below the bar: centered there, and again each time the keyboard moves
    const place = () => {
      msg.focus({ preventScroll: true });
      const vv = window.visualViewport, top = (vv ? vv.offsetTop : 0) + 72, bottom = vv ? vv.offsetTop + vv.height : innerHeight;
      const label = msg.closest("label") || msg, a = label.getBoundingClientRect(), b = msg.getBoundingClientRect();
      const from = Math.min(a.top, b.top), to = Math.max(a.bottom, b.bottom) + 8;
      let by = 0;
      if (to - from >= bottom - top) by = from - top;                    // too tall for the room: the label first
      else if (from < top || to > bottom) by = (from + to) / 2 - (top + bottom) / 2;
      if (Math.abs(by) > 1) scrollBy({ top: by, behavior: reduce.matches ? "auto" : "smooth" });
    };
    if (window.visualViewport) {
      let t = 0;
      visualViewport.addEventListener("resize", () => { if (document.activeElement === msg) { clearTimeout(t); t = setTimeout(place, 120); } });
    }
    const watch = () => {
      const top = sec ? sec.getBoundingClientRect().top : 0;
      rest = Math.abs(top - prev) < 0.5 ? rest + 1 : 0; prev = top;
      if ((rest >= 6 && Math.abs(top) < 140) || performance.now() - began > 4000) { setTimeout(focusMsg, 350); return; }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
})();
