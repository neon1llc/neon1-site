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
  // The wave map: a displacement map (red and green carry the push along x and y, 128 is none) of rings round the middle. Their wavelength grows
  // with the distance (a logarithmic chirp), and a shell of strength sits around them, so it reads as a train of waves with calm inside and outside.
  // It is drawn once; the filter scales it out from the screen's middle, which stretches the waves as they travel
  let mapURL = "";
  const waveMap = () => {
    if (mapURL) return mapURL;
    const N = 256, c = document.createElement("canvas"); c.width = c.height = N;
    const g = c.getContext("2d"), img = g.createImageData(N, N), RINGS = 6.5, CHIRP = 3.2;
    const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + .5) / N * 2 - 1, y = (j + .5) / N * 2 - 1, r = Math.hypot(x, y), o = (j * N + i) * 4;
      let u = 0, v = 0;
      if (r < 1 && r > 1e-4) {
        const phase = RINGS * 2 * Math.PI * Math.log(1 + CHIRP * r) / Math.log(1 + CHIRP);
        const k = Math.sin(phase) * smooth(0, .16, r) * (1 - smooth(.5, 1, r)) * (1 + CHIRP * r) / (1 + CHIRP); // the push grows with the wavelength, so the waves stay as steep as they spread
        u = k * x / r; v = k * y / r;
      }
      img.data[o] = 127.5 + 127.5 * u; img.data[o + 1] = 127.5 + 127.5 * v; img.data[o + 2] = 128; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return (mapURL = c.toDataURL("image/png"));
  };
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 600));
  idle(() => { if (!still.matches && WAVY) waveMap(); });
  // The filter the CSS names (css/pill.css): the map spreads out from the middle of the screen as time runs, and its push rises to a peak and falls
  const waves = (ms) => {
    const NS = "http://www.w3.org/2000/svg", W = innerWidth, H = innerHeight, reach = Math.hypot(W, H) / 2;
    const svg = document.createElementNS(NS, "svg"); svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.setAttribute("aria-hidden", "true"); svg.style.position = "absolute";
    // Two copies of the filter, used by turns: Safari 18 doesn't redraw a transition's snapshot when the filter it names is edited in place, but does when the CSS names another one.
    // Outside the map's rim the map is flat grey (no push), not clear, which would read as a push of half the strength
    const one = (id) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB"><feFlood flood-color="rgb(128 128 128)" result="g"/><feImage href="${waveMap()}" preserveAspectRatio="none" x="0" y="0" width="1" height="1" result="i"/><feMerge result="m"><feMergeNode in="g"/><feMergeNode in="i"/></feMerge><feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" result="d"/><feComposite in="d" in2="SourceGraphic" operator="over"/></filter>`;
    svg.innerHTML = one("pillWaveA") + one("pillWaveB");
    document.body.append(svg);
    const pair = ["A", "B"].map((k) => { const f = svg.querySelector("#pillWave" + k); return { id: "pillWave" + k, map: f.querySelector("feImage"), push: f.querySelector("feDisplacementMap") }; });
    let turn = 0;
    const S0 = .08, S1 = 2.1, STEEP = .04; // the map's half-width in halves of the screen's diagonal, at the start and end; the push at the map's rim, as a share of its half-width
    const smooth = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
    const frame = (t) => {
      const e = 1 - Math.pow(1 - t, 2.2), half = (S0 + (S1 - S0) * e) * reach, env = smooth(0, .1, t) * (1 - smooth(.62, 1, t));
      const { id, map, push } = pair[turn ^= 1];
      map.setAttribute("x", String(W / 2 - half)); map.setAttribute("y", String(H / 2 - half));
      map.setAttribute("width", String(half * 2)); map.setAttribute("height", String(half * 2));
      push.setAttribute("scale", (STEEP * half * env * 2).toFixed(1)); // the map spans -1..1 in each channel, and the push is scale/2 at full strength
      root.style.setProperty("--pill-f", `url(#${id})`);
    };
    frame(0);
    return {
      run: () => new Promise((done) => {
        const t0 = performance.now();
        const tick = (now) => { const t = Math.min(1, (now - t0) / ms); frame(t); if (t < 1) requestAnimationFrame(tick); else done(); };
        requestAnimationFrame(tick);
      }),
      end: () => { svg.remove(); root.style.removeProperty("--pill-f"); },
    };
  };
  // Safari's engine bends a transition's snapshots with an SVG filter; Chrome and Firefox ignore a filter by reference there, so they get the cross-fade alone, a little shorter
  const WAVY = /AppleWebKit/.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent);
  const SWITCH_MS = WAVY ? 2800 : 1600;
  const go = async (kb) => {
    if (busy) return; busy = true; disarm();
    const toMatrix = kind === "red", r = btn.getBoundingClientRect();
    if (!kb) { rest = [r.left + r.width / 2, r.top + r.height / 2]; btn.blur(); btn.classList.add("settle"); }
    // The new pill shows at once (its fade would otherwise run unseen, under the transition, and pop in at the end)
    const swap = () => {
      root.dataset.pill = "1"; API.set(toMatrix ? "matrix" : lastTheme()); delete root.dataset.pill; kind = ""; show();
      btn.style.transition = "none"; btn.classList.add("ready"); void btn.offsetWidth; btn.style.transition = "";
    };
    if (still.matches || root.dataset.motion === "off" || typeof document.startViewTransition !== "function") { swap(); busy = false; return; }
    root.style.setProperty("--pill-d", SWITCH_MS + "ms"); root.classList.add("pill-vt");
    const field = WAVY ? waves(SWITCH_MS) : null;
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
