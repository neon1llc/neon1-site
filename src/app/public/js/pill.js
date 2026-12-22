// js/pill.js - The landing's pill (css/pill.css): red on every look but Matrix, blue on Matrix. Hover or focus shows its words and lifts it;
// a touch's first tap does the same and the second tap switches. The switch washes the page through pale light (waking) or darkness (going back
// to sleep) with silver rings spreading from the pill, and changes only the theme: the person's light or dark mode stays. Loaded after the first paint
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
  const place = () => {
    const bar = document.querySelector(".n1-bar"); if (!bar) return;
    const w = root.clientWidth, st = slot.style;
    let right = 0;
    for (const e of bar.querySelectorAll(".theme-sw, #menuBtn")) { const r = e.getBoundingClientRect(); if (r.width > 0) right = Math.max(right, r.right); }
    const mark = bar.querySelector(".n1-logo svg")?.getBoundingClientRect();
    if (right) st.setProperty("--pill-r", (w - right) + "px");
    if (mark && mark.width) {
      const pw = mark.width * INK.w, inkLeft = mark.left + mark.width * INK.l;
      st.setProperty("--pw", pw + "px"); st.setProperty("--pill-l", inkLeft + "px");
      let low = mark.top + mark.height * INK.b; // the lowest bottom of any item in the bar: the mark's strokes, the logo link, the last controls
      for (const e of bar.querySelectorAll(".n1-logo, .theme-sw, #menuBtn")) { const r = e.getBoundingClientRect(); if (r.width > 0) low = Math.max(low, r.bottom); }
      st.setProperty("--pill-gap", Math.max(0, bar.getBoundingClientRect().bottom - low) + "px");
      // The light: away from the wordmark's center, strongest near it
      const neon = root.dataset.siteStyle === "matrix" && root.dataset.siteTheme === "matrix";
      const b = btn.getBoundingClientRect();
      let dx = 1, dy = 1.5, k = 3;
      if (neon && b.width) {
        const vx = b.left + b.width / 2 - (mark.left + mark.width / 2), vy = b.top + b.height / 2 - (mark.top + mark.height / 2), d = Math.hypot(vx, vy) || 1;
        dx = vx / d; dy = vy / d; k = 3.4; st.setProperty("--gk", Math.max(0, Math.min(1, 1.15 - d / 1600)).toFixed(2));
      }
      const [hx, hy] = turn(dx, dy, 7); // the lifted pill is turned -7deg, so its glint turns back by 7deg to keep its side of the light
      st.setProperty("--sx", (dx * k).toFixed(2) + "px"); st.setProperty("--sy", (dy * k).toFixed(2) + "px");
      st.setProperty("--hx", (hx * k).toFixed(2) + "px"); st.setProperty("--hy", (hy * k).toFixed(2) + "px");
    }
  };
  new ResizeObserver(place).observe(document.body);
  document.fonts?.ready.then(place);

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
  let pointer = "mouse", timer = 0, warm = false;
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

  let busy = false;
  const ripple = (x, y, delay) => {
    const ring = document.createElement("div"); ring.className = "pill-ring"; document.body.append(ring);
    const far = Math.min(3.4, Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 2.2 / 600);
    const a = ring.animate([{ transform: `translate(${x}px, ${y}px) scale(.06)`, opacity: .9 }, { offset: .6, opacity: .35 }, { transform: `translate(${x}px, ${y}px) scale(${far})`, opacity: 0 }], { duration: 4500, delay, easing: "cubic-bezier(.2,.6,.3,1)", fill: "both" });
    a.finished.then(() => ring.remove(), () => ring.remove());
  };
  // The page itself warps like liquid glass: a displacement filter on the root whose strength rises to the swap and falls after it
  const warp = (ms) => {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg"); svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.setAttribute("aria-hidden", "true"); svg.style.position = "absolute";
    svg.innerHTML = '<filter id="pillWarp" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".006 .011" numOctaves="2" seed="7" result="n"/><feDisplacementMap id="pillDisp" in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>';
    document.body.append(svg); const disp = svg.querySelector("#pillDisp"); root.style.filter = "url(#pillWarp)";
    const t0 = performance.now();
    return new Promise((done) => {
      const tick = (now) => {
        const t = Math.min(1, (now - t0) / ms), k = Math.sin(Math.PI * t); disp.setAttribute("scale", String(Math.round(k * k * 90)));
        if (t < 1) requestAnimationFrame(tick); else { root.style.filter = ""; svg.remove(); done(); }
      };
      requestAnimationFrame(tick);
    });
  };
  const go = async (kb) => {
    if (busy) return; busy = true; disarm();
    const toMatrix = kind === "red", r = btn.getBoundingClientRect();
    btn.classList.remove("ready"); // the old pill starts fading the moment of the click
    if (!kb) { rest = [r.left + r.width / 2, r.top + r.height / 2]; btn.blur(); btn.classList.add("settle"); }
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const swap = () => { root.dataset.pill = "1"; API.set(toMatrix ? "matrix" : lastTheme()); delete root.dataset.pill; kind = ""; show(); };
    if (still.matches || root.dataset.motion === "off") { swap(); busy = false; return; }
    const wash = document.createElement("div"); wash.className = "pill-wash " + (toMatrix ? "wake" : "sleep");
    wash.style.setProperty("--ox", (x / innerWidth * 100) + "%"); wash.style.setProperty("--oy", (y / innerHeight * 100) + "%");
    document.body.append(wash);
    ripple(x, y, 0); ripple(x, y, 540);
    const peak = toMatrix ? .5 : .74, IN = 1260, OUT = 2280;
    const warping = warp(IN + OUT + 180);
    await wash.animate([{ opacity: 0 }, { opacity: peak }], { duration: IN, easing: "ease-in", fill: "forwards" }).finished.catch(() => {});
    swap(); // the old pill goes and the new one shows at the moment of the switch, under the wash
    await new Promise((res) => setTimeout(res, 180));
    await wash.animate([{ opacity: peak }, { opacity: 0 }], { duration: OUT, easing: "ease-out", fill: "forwards" }).finished.catch(() => {});
    await warping; wash.remove(); busy = false;
  };
  btn.addEventListener("click", (e) => {
    if (pointer === "touch" && !btn.classList.contains("armed")) { unsettle(); btn.classList.add("armed"); timer = setTimeout(disarm, 6000); return; }
    go(e.detail === 0);
  });
}
