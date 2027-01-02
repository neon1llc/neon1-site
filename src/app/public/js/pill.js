// js/pill.js - The landing's pill (css/pill.css): red on every look but Matrix, blue on Matrix. Hover or focus lifts it;
// a touch's first tap does the same and the second tap switches. The switch cross-fades the page into the other look while waves run out from the
// middle of the screen, longer the farther they go, and changes only the theme: the person's light or dark mode stays. Loaded after the first paint
const root = document.documentElement;
const NAME = { red: "Switch to the Matrix theme", blue: "Back to your theme" };
const top = document.getElementById("top");
const API = window.n1Theme;
if (top && API) {
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const LAST = "neon1.pill.last";
  const remember = () => { const t = API.get(); if (t !== "matrix") { try { (window.neon1Display?.() ?? localStorage).setItem(LAST, t); } catch { /* storage off */ } } };
  const lastTheme = () => { try { const t = (window.neon1Display?.() ?? localStorage).getItem(LAST); return t && t !== "matrix" ? t : "sentinel"; } catch { return "sentinel"; } };
  remember();

  const slot = document.createElement("div"); slot.className = "pill-slot";
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "pill-btn";
  btn.innerHTML = '<span class="pill-cast" aria-hidden="true"></span><span class="pill-body" aria-hidden="true"></span>';
  slot.append(btn); slot.dataset.side = "right"; top.append(slot);

  // The bar's own measures: the pill is as wide as the logo's mark, sits under the bar by the mark's own gap to the bar's foot, and lines up with the
  // mark's left ink (blue) or the last control's right edge (red). In Matrix's dark mode the glowing wordmark is the light: its direction sets the glint and shadow
  const INK = { l: 4.2 / 64, w: 55.6 / 64, b: 61.8 / 64 }; // the mark's strokes inside its box
  const turn = (x, y, deg) => { const a = deg * Math.PI / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
  // The lifted pill's own measures (css/pill.css): up, turned, larger
  const liftOf = () => { const c = getComputedStyle(slot); return { y: parseFloat(c.getPropertyValue("--lift-y")) || 0, r: parseFloat(c.getPropertyValue("--lift-r")) || 0, s: parseFloat(c.getPropertyValue("--lift-s")) || 1 }; };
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
      const lift = liftOf();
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

  let kind = "";
  const show = () => {
    const k = API.get() === "matrix" ? "blue" : "red";
    if (k === kind) return;
    kind = k; btn.classList.remove("ready", "armed", "pill-red", "pill-blue"); btn.classList.add("pill-" + k);
    slot.dataset.side = k === "blue" ? "left" : "right"; btn.setAttribute("aria-label", NAME[k]);
    place();
    requestAnimationFrame(() => requestAnimationFrame(() => btn.classList.add("ready")));
  };
  show();
  document.addEventListener("n1:theme", () => { remember(); if (!busy) show(); place(); });

  // Touch: the first tap is the hover state, the second switches; a tap elsewhere or a scroll puts it back
  let pointer = "mouse", timer = 0, warm = false, busy = false;
  // A finger or pointer on its way to the pill: everything the switch needs is fetched then, so the press itself waits on nothing
  const preload = () => { if (warm) return; warm = true; import("/js/matrix-effects.js").then((m) => m.fetched()).catch(() => {}); document.fonts?.load('700 40px "JetBrains Mono"', "neon1").catch(() => {}); };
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

  // Three things run on one clock, the cross-fade's own: the page's fade (css/pill.css), the waves that bend it (js/pill-waves.js), and the wordmark, which
  // crosses above them in a straight line, untouched by the waves (js/pill-mark.js)
  const WEBKIT = /AppleWebKit/.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent), CHROMIUM = /Chrome\//.test(navigator.userAgent), SWITCH_MS = 2800, RINGS = new URLSearchParams(location.search).get("ripple") === "rings";
  const JUDGE = { frames: 6, most: 700, late: 60, lateWebkit: 250 }; // the first frames of a switch, by count or ms, and the usual gap past which the waves are left out (Safari's engine draws them slower, and still well enough to see)
  const BAR = ".n1-bar .n1-logo, .n1-bar .links a"; // what sits a little apart in the two looks' bars
  let loaded = null;
  const load = () => (loaded ||= Promise.all([import("/js/pill-mark.js"), WEBKIT || CHROMIUM ? import("/js/pill-waves.js") : null]).catch((e) => { loaded = null; throw e; }));
  if (!still.matches) (window.requestIdleCallback || ((f) => setTimeout(f, 600)))(() => { if (RINGS) preload(); load().then(([, w]) => (RINGS ? w?.ringMap() : w?.waveMap())).catch(() => {}); });
  // The trial answers the press itself: one light ring leaves the pill over the live page while the switch is still being got ready (css/pill.css)
  const lead = (r) => {
    const box = document.createElement("div"); box.className = "pill-lead"; box.setAttribute("aria-hidden", "true");
    const ring = document.createElement("i"); ring.style.left = r.left + r.width / 2 + "px"; ring.style.top = r.top + r.height / 2 + "px";
    box.append(ring); document.body.append(box);
    return () => { box[Symbol.for("n1.leaving")] = true; box.remove(); };
  };
  // The fade's curve, cubic-bezier(.45, 0, .55, 1): how far along it is at a share t of its time
  const eased = (t) => {
    if (t <= 0 || t >= 1) return t <= 0 ? 0 : 1;
    let lo = 0, hi = 1, s = t;
    for (let i = 0; i < 24; i++) { const x = 3 * (1 - s) ** 2 * s * .45 + 3 * (1 - s) * s * s * .55 + s ** 3; if (x < t) lo = s; else hi = s; s = (lo + hi) / 2; }
    return 3 * (1 - s) * s * s + s ** 3;
  };
  const go = async (kb) => {
    if (busy) return; busy = true; disarm();
    const toMatrix = kind === "red", r = btn.getBoundingClientRect(), brand = top.querySelector(".brand");
    if (!kb) { rest = [r.left + r.width / 2, r.top + r.height / 2]; btn.blur(); btn.classList.add("settle"); }
    const moves = !still.matches && root.dataset.motion !== "off";
    const unlead = RINGS && moves ? lead(r) : null;
    // The new pill shows at once (its fade would otherwise run unseen, under the transition, and pop in at the end)
    // Going to Matrix, the rain is built (its first 40 rows, about half a second) before the new page is captured, so that work happens under the still old page, not as the waves start
    // The files come first, with the page still live: a download inside the transition holds the page frozen until it lands (4 s on a slow line)
    const face = document.fonts?.load(toMatrix ? '700 40px "JetBrains Mono"' : '700 40px "Figtree"', "neon1").catch(() => {});
    const effects = toMatrix ? await import("/js/matrix-effects.js").then(async (m) => { await m.fetched(); return m; }).catch(() => null) : null;
    await face;
    let field = null, mark = null, waved = null, named = [];
    const swap = async () => {
      // The hero's lines are already on their way in with the page, so their own rise is over before it starts
      top.querySelectorAll(".reveal").forEach((e) => e.classList.add("risen"));
      root.dataset.pill = "1"; API.set(toMatrix ? "matrix" : lastTheme()); delete root.dataset.pill; kind = ""; show();
      await effects?.start().catch(() => {});
      btn.style.transition = "none"; btn.classList.add("ready"); void btn.offsetWidth; btn.style.transition = "";
      mark?.aim();
      if (RINGS) field = waved?.rings() ?? null; // only in the new look's picture, so they never stand still on the live page
    };
    if (!moves || typeof document.startViewTransition !== "function") { swap(); unlead?.(); busy = false; return; }
    const parts = await load().catch(() => null);
    root.style.setProperty("--pill-d", SWITCH_MS + "ms"); root.classList.add("pill-vt");
    let ticking = 0;
    const finish = () => { cancelAnimationFrame(ticking); named.forEach((e) => { e.style.viewTransitionName = ""; }); mark?.end(); root.classList.remove("pill-vt"); root.style.removeProperty("--pill-d"); field?.end(); unlead?.(); busy = false; };
    // The ring is on screen and moving before the page is held for its pictures
    if (unlead) await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    try {
      if (parts) { waved = parts[1]; mark = parts[0].mark(brand); if (!RINGS) field = parts[1]?.waves(root, CHROMIUM) ?? null; }
      // The bar's words move the few pixels between their two places, so they don't show double in mid-fade. Under Chrome's pane they still ride the waves; Safari's filter would miss them, so there they fade with the page
      if (CHROMIUM) named = [...document.querySelectorAll(BAR)].filter((e) => e.getClientRects().length);
      named.forEach((e, i) => { e.style.viewTransitionName = "pill-bar-" + i; });
      const vt = document.startViewTransition(swap);
      vt.ready.then(() => {
        const parts = document.getAnimations().filter((a) => a.effect?.pseudoElement?.startsWith("::view-transition")), fade = parts.find((a) => a.effect.pseudoElement === "::view-transition-new(root)");
        // The run starts on the transition's first frame, so a press is answered at once. The frames' pace tells whether this computer can draw the waves:
        // a graphics chip does so easily, but no page can ask for one, so where the first frames come late the switch goes on without them
        const pace = [], from = performance.now(); let last = 0, waving = true, judged = false;
        const judge = (now) => {
          if (last) pace.push(now - last);
          last = now;
          if (pace.length < JUDGE.frames && (!pace.length || now - from < JUDGE.most)) return;
          judged = true;
          if ([...pace].sort((a, b) => a - b)[pace.length >> 1] > (CHROMIUM ? JUDGE.late : JUDGE.lateWebkit)) { waving = false; field?.rest(); }
        };
        const tick = (now) => {
          ticking = requestAnimationFrame(tick);
          if (!judged) judge(now);
          const t = Math.max(0, Math.min(1, (fade?.currentTime ?? now - from) / SWITCH_MS));
          if (waving) field?.draw(t);
          mark?.draw(eased(t));
        };
        ticking = requestAnimationFrame(tick);
      }, () => {});
      await vt.finished.catch(() => {});
    } catch { swap(); }
    finish();
  };
  btn.addEventListener("click", (e) => {
    if (pointer === "touch" && !btn.classList.contains("armed")) { unsettle(); btn.classList.add("armed"); timer = setTimeout(disarm, 6000); return; }
    go(e.detail === 0);
  });
}
