// js/pill.js - The landing's pill (css/pill.css): red on every look but Matrix, blue on Matrix. Hover or focus shows its words and lifts it;
// a touch's first tap does the same and the second tap switches. The switch cross-fades the page into the other look while waves run out from the
// middle of the screen, longer the farther they go, and changes only the theme: the person's light or dark mode stays. Loaded after the first paint
const root = document.documentElement;
const WORDS = { red: "see how deep the rabbit hole goes", blue: "believe whatever you want to believe" };
const NAME = { red: "See how deep the rabbit hole goes: switch to the Matrix theme", blue: "Believe whatever you want to believe: back to your theme" };
const top = document.getElementById("top");
const API = window.n1Theme;
if (top && API) {
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const LAST = "neon1.pill.last";
  const remember = () => { const t = API.get(); if (t !== "matrix") { try { localStorage.setItem(LAST, t); } catch { /* storage off */ } } };
  const lastTheme = () => { try { const t = localStorage.getItem(LAST); return t && t !== "matrix" ? t : "sentinel"; } catch { return "sentinel"; } };
  remember();

  const slot = document.createElement("div"); slot.className = "pill-slot";
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "pill-btn";
  btn.innerHTML = '<span class="pill-cast" aria-hidden="true"></span><span class="pill-body" aria-hidden="true"></span>';
  const cap = document.createElement("span"); cap.className = "pill-cap"; cap.setAttribute("aria-hidden", "true");
  slot.append(btn, cap); slot.dataset.side = "right"; top.append(slot);

  // The bar's own measures: the pill is as wide as the logo's mark, sits under the bar by the mark's own gap to the bar's foot, and lines up with the
  // mark's left ink (blue) or the last control's right edge (red). In Matrix's dark mode the glowing wordmark is the light: its direction sets the glint and shadow
  const INK = { l: 4.2 / 64, w: 55.6 / 64, b: 61.8 / 64 }; // the mark's strokes inside its box
  const turn = (x, y, deg) => { const a = deg * Math.PI / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
  // The lifted pill's own measures (css/pill.css): up, turned, larger. The words sit as far under its lifted edge as that edge is under the bar
  const liftOf = () => { const c = getComputedStyle(slot); return { y: parseFloat(c.getPropertyValue("--lift-y")) || 0, r: parseFloat(c.getPropertyValue("--lift-r")) || 0, s: parseFloat(c.getPropertyValue("--lift-s")) || 1 }; };
  const CAP_GAP = .5; // the words sit under the lifted pill by this share of the pill's gap under the bar
  // The bar is fixed and the pill scrolls with the page, so the gap between them is read where the pill rests: placing also runs
  // while scrolled (a phone's toolbar resizes the view), and a gap read off the bar then put the words far above the pill
  const capTop = (gap, lift) => {
    const b = btn.getBoundingClientRect(); if (!b.width) return;
    const a = lift.r * Math.PI / 180, half = lift.s * (b.width / 2 * Math.sin(a) + b.height / 2 * Math.cos(a)), mid = b.top + b.height / 2 - lift.y; // the lifted pill's vertical half-extent and centre
    const top = slot.getBoundingClientRect().top, above = mid - half - (top - gap);
    slot.style.setProperty("--cap-top", (mid + half + above * CAP_GAP - top).toFixed(2) + "px");
  };
  const place = () => {
    const bar = document.querySelector(".n1-bar"); if (!bar) return;
    const st = slot.style, box = slot.getBoundingClientRect(); // the slot's own edges, so a zoomed or re-laid page can't leave the pill off its mark
    let right = 0;
    for (const e of bar.querySelectorAll(".theme-sw, #menuBtn")) { const r = e.getBoundingClientRect(); if (r.width > 0) right = Math.max(right, r.right); }
    const mark = bar.querySelector(".n1-logo svg")?.getBoundingClientRect();
    if (right) st.setProperty("--pill-r", Math.max(0, box.right - right) + "px");
    if (mark && mark.width) {
      const pw = mark.width * INK.w, inkLeft = mark.left + mark.width * INK.l;
      st.setProperty("--pw", pw + "px"); st.setProperty("--pill-l", Math.max(0, inkLeft - box.left) + "px");
      // The gap under the bar is the menu button's own gap above the bar's foot (the last control's where there is no menu button, the mark's otherwise), so both scale together
      const menu = bar.querySelector("#menuBtn")?.getBoundingClientRect(), last = menu?.width ? menu : [...bar.querySelectorAll(".theme-sw")].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0);
      const low = last ? last.bottom : mark.top + mark.height * INK.b;
      const gap = Math.max(0, bar.getBoundingClientRect().bottom - low);
      st.setProperty("--pill-gap", gap + "px");
      const lift = liftOf(); capTop(gap, lift);
      // The light: the Matrix wordmark's glow above, strongest near it
      const neon = root.dataset.effects === "matrix" && getComputedStyle(root).getPropertyValue("--dark").trim() === "1";
      const b = btn.getBoundingClientRect();
      let dx = 1, dy = 1.5, k = 3;
      if (neon && b.width) {
        // The pill scrolls with the page and the bar's mark does not, so the strength is read from where the pill rests (page top)
        const vx = b.left + b.width / 2 - (mark.left + mark.width / 2), vy = b.top + scrollY + b.height / 2 - (mark.top + mark.height / 2), d = Math.hypot(vx, vy) || 1;
        dx = Math.max(-.5, Math.min(.5, vx / d)); dy = 1; k = 3.4; // the glow is above the pill, always: the glint stays on its top whatever the scroll, return, or restore; only its slant follows the mark
        st.setProperty("--gk", Math.max(0, Math.min(1, 1.15 - d / 1600)).toFixed(2));
      }
      const [hx, hy] = turn(dx, dy, lift.r); // the lifted pill is turned by -lift.r, so its glint turns back by as much to keep its side of the light
      st.setProperty("--sx", (dx * k).toFixed(2) + "px"); st.setProperty("--sy", (dy * k).toFixed(2) + "px");
      st.setProperty("--hx", (hx * k).toFixed(2) + "px"); st.setProperty("--hy", (hy * k).toFixed(2) + "px");
    }
  };
  new ResizeObserver(place).observe(document.body);
  document.fonts?.ready.then(place);
  // A pinch zoom, a turned phone, or a page restored from the back button changes the page's measure without always resizing the body
  let again = 0;
  const later = () => { cancelAnimationFrame(again); again = requestAnimationFrame(place); };
  addEventListener("resize", later); addEventListener("pageshow", later); addEventListener("orientationchange", later);
  window.visualViewport?.addEventListener("resize", later);

  // The words in two lines of near-equal width (the CSS shows them as one line on touch screens)
  const WORD_CANVAS = document.createElement("canvas").getContext("2d");
  const words = (k) => {
    const text = WORDS[k].split(" "); WORD_CANVAS.font = getComputedStyle(cap).font;
    let best = 1, gap = Infinity;
    for (let i = 1; i < text.length; i++) { const d = Math.abs(WORD_CANVAS.measureText(text.slice(0, i).join(" ")).width - WORD_CANVAS.measureText(text.slice(i).join(" ")).width); if (d < gap) { gap = d; best = i; } }
    cap.replaceChildren();
    [text.slice(0, best), text.slice(best)].forEach((part, i) => { const l = document.createElement("span"); l.className = "l"; l.textContent = part.join(" ") + (i ? "" : " "); cap.append(l); });
  };

  let kind = "";
  const show = () => {
    const k = API.get() === "matrix" ? "blue" : "red";
    if (k === kind) return;
    kind = k; btn.classList.remove("ready", "armed", "pill-red", "pill-blue"); btn.classList.add("pill-" + k);
    slot.dataset.side = k === "blue" ? "left" : "right"; words(k); btn.setAttribute("aria-label", NAME[k]);
    place();
    requestAnimationFrame(() => requestAnimationFrame(() => btn.classList.add("ready")));
  };
  show();
  document.addEventListener("n1:theme", () => { remember(); if (!busy) show(); place(); });
  document.fonts?.ready.then(() => { if (kind) words(kind); place(); });

  // Touch: the first tap is the hover state, the second switches; a tap elsewhere or a scroll puts it back
  let pointer = "mouse", timer = 0, warm = false, busy = false;
  const preload = () => { if (warm) return; warm = true; import("/js/matrix-effects.js").catch(() => {}); };
  for (const t of ["pointerover", "focus", "touchstart"]) btn.addEventListener(t, preload, { passive: true });
  btn.addEventListener("pointerdown", (e) => { pointer = e.pointerType || "mouse"; });
  const disarm = () => { btn.classList.remove("armed"); clearTimeout(timer); };
  // After a switch the new pill rests, even with the pointer still on it or a finger just lifted, until the pointer leaves or moves away
  // A hover counts only after the pointer really moves: a cursor left still over the pill at load (or after a switch) is not a hover
  const born = performance.now();
  addEventListener("pointermove", (e) => { if (e.pointerType !== "touch" && (e.movementX || e.movementY || performance.now() - born > 900)) btn.classList.add("moved"); }, { passive: true });
  let rest = null;
  const unsettle = () => { btn.classList.remove("settle"); rest = null; };
  btn.addEventListener("pointerleave", unsettle);
  btn.addEventListener("pointermove", (e) => { if (rest && Math.hypot(e.clientX - rest[0], e.clientY - rest[1]) > 8) unsettle(); });
  document.addEventListener("pointerdown", (e) => { if (!btn.contains(e.target)) disarm(); });
  addEventListener("scroll", disarm, { passive: true });

  // The page bends in two ways, both on the same outgoing waves from the screen's middle: Safari's engine bends the snapshots with an SVG filter (js/pill-waves.js);
  // the others, which ignore a filter on a transition's snapshots, ride the landing's blocks on the compositor (js/pill-ripple.js)
  const WAVY = /AppleWebKit/.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent), SWITCH_MS = 2800;
  const part = WAVY ? "/js/pill-waves.js" : "/js/pill-ripple.js";
  let loaded = null;
  const load = () => (loaded ||= import(part));
  if (!still.matches) (window.requestIdleCallback || ((f) => setTimeout(f, 600)))(() => load().then((m) => m.waveMap?.()).catch(() => {}));
  const go = async (kb) => {
    if (busy) return; busy = true; disarm();
    const toMatrix = kind === "red", r = btn.getBoundingClientRect();
    if (!kb) { rest = [r.left + r.width / 2, r.top + r.height / 2]; btn.blur(); btn.classList.add("settle"); }
    // The new pill shows at once (its fade would otherwise run unseen, under the transition, and pop in at the end)
    // Going to Matrix, the rain is built (its first 40 rows, about half a second) before the new page is captured, so that work happens under the still old page, not as the waves start
    // The files come first, with the page still live: a download inside the transition holds the page frozen until it lands (4 s on a slow line)
    const effects = toMatrix ? await import("/js/matrix-effects.js").then(async (m) => { await m.fetched(); return m; }).catch(() => null) : null;
    const swap = async () => {
      root.dataset.pill = "1"; API.set(toMatrix ? "matrix" : lastTheme()); delete root.dataset.pill; kind = ""; show();
      await effects?.start().catch(() => {});
      btn.style.transition = "none"; btn.classList.add("ready"); void btn.offsetWidth; btn.style.transition = "";
    };
    if (still.matches || root.dataset.motion === "off" || typeof document.startViewTransition !== "function") { swap(); busy = false; return; }
    root.style.setProperty("--pill-d", SWITCH_MS + "ms"); root.classList.add("pill-vt");
    const field = await load().then((m) => (WAVY ? m.waves : m.ripple)(root, SWITCH_MS), () => null);
    const finish = () => { root.classList.remove("pill-vt"); root.style.removeProperty("--pill-d"); field?.end(); busy = false; };
    try {
      const vt = document.startViewTransition(swap);
      vt.ready.then(() => field?.run(), () => {});
      await vt.finished.catch(() => {});
    } catch { swap(); }
    finish();
  };
  btn.addEventListener("click", (e) => {
    if (pointer === "touch" && !btn.classList.contains("armed")) { unsettle(); btn.classList.add("armed"); timer = setTimeout(disarm, 6000); return; }
    go(e.detail === 0);
  });
}
