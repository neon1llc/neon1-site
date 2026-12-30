// src/app/public/js/svc-motion.js - The service cards on a phone (css/svc-motion.css): a wheel the finger spins freely,
// and an arrow under it that unrolls the wheel into the plain list and rolls it back up. The cards stay where they are
// in the page, so without this script, with reduced motion, or on a short screen they are the readable list.

const phone = matchMedia("(max-width: 640px)");
// Motion off under reduced motion or the site's motion switch, read at each use
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
// Small math: clamp, linear blend, degrees to radians, and smoothstep easing
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, p) => a + (b - a) * p;
const RAD = Math.PI / 180;
const smooth = (p) => p * p * (3 - 2 * p);

// Turns one service grid into the phone wheel, with the shutter button that rolls it to the list and back
function wheel(grid, cards) {
  const n = cards.length, step = 360 / n, section = grid.closest("section");
  let mode = "off", angle = 0, speed = 0, tick = 0, last = 0, H = 0, R = 0, dragged = false, tau = 0.6, goal = null, wide = 0, hands = false;

  // The shutter: a box at the foot of the wheel, made here so a page without the script has no dead button
  const row = document.createElement("div");
  row.className = "svc-turn-row";
  row.innerHTML = '<button class="n1-slab svc-turn" type="button" aria-controls="' + grid.id + '"><span class="arr" aria-hidden="true"></span></button>';
  const turn = row.firstChild;
  const label = (open = mode === "list") => { turn.setAttribute("aria-expanded", String(open)); turn.setAttribute("aria-label", open ? "Roll the services back up" : "Show all services as a list"); };
  // The shutter's width follows the belt: wide as a card while the cards hang in the list, narrow as the turned-in card above it while they are a wheel;
  // it eases over the belt's run on the belt's own ease (smoothstep is cubic-bezier(1/3, 0, 2/3, 1)), so it is as wide as the first card is far down the line
  const shutter = (wide) => { row.setAttribute("data-ease", ""); row.toggleAttribute("data-wide", wide); };
  const point = (deg) => turn.style.setProperty("--turn", deg + "deg");

  // The shutter's rolled-up shape: the drawn bottom of the card turned in just above it, where that card's side edges meet the box's top (the grid's
  // bottom). It follows the drum on every frame. Four zero-size marks sit at the card's corners and the browser reports where each is drawn, whatever transforms (perspective, the lean the
  // drum gives) sit above them; the side edges are read at that line
  const marks = new WeakMap();
  const corners = (card) => {
    if (!marks.has(card)) marks.set(card, [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => {
      const m = document.createElement("i");
      m.setAttribute("aria-hidden", "true");
      m.style.cssText = `position:absolute;width:0;height:0;pointer-events:none;left:calc(${x * 100}% + ${x ? 1 : -1}px);top:calc(${y * 100}% + ${y ? 1 : -1}px)`; // the border's outer edge: one px outside the padding box
      card.appendChild(m);
      return m;
    }));
    return marks.get(card).map((m) => { const r = m.getBoundingClientRect(); return { x: r.left, y: r.top }; });
  };
  const narrow = () => {
    if (mode === "off" || mode === "list") return;
    // The card next below the front, and the one after it: as the first turns to the front the width passes from it to the second, so no frame jumps
    const below = cards.map((_, i) => ({ i, d: (at(i) + 360) % 360 })).filter((c) => c.d > 0.01).sort((a, b) => a.d - b.d), [one, two] = below;
    if (!two) return;
    const g = grid.getBoundingClientRect();
    const sides = ({ i }) => {
      const [tl, tr, bl, br] = corners(cards[i]), edge = (a, b) => a.x + (b.x - a.x) * clamp((g.bottom - a.y) / (b.y - a.y || 1));
      return [edge(tl, bl), edge(tr, br)];
    };
    const t = smooth(clamp(one.d / (step * .75))), a = t > 0 ? sides(one) : sides(two), b = t < 1 ? sides(two) : a;
    const l = lerp(b[0], a[0], t), r = lerp(b[1], a[1], t);
    if (r - l > 0) { row.style.setProperty("--shutter-w", (r - l).toFixed(2) + "px"); row.style.setProperty("--shutter-x", (l - g.left).toFixed(2) + "px"); }
  };

  // The drawings on each card (js/start.js plays them on these events). On the wheel a card draws once it has been the front one for 0.2 s, whether the drum is
  // still, coasting, or under a finger that keeps it moving, so a fast spin draws nothing; unrolled, the cards draw top to bottom as they come into view; the wheel closing hides them all again
  const fire = (card, type) => card.dispatchEvent(new CustomEvent("svc:" + type));
  const hide = () => cards.forEach((c) => fire(c, "reset"));
  const played = new Set();
  let front = -2, dwell = 0, onScreen = false, io = null, pend = [], free = 0;
  // A card turned out of sight, or the whole wheel scrolled away, draws again when it is back
  const forget = (i) => { if (played.delete(i)) fire(cards[i], "reset"); };
  const watch = () => {
    if (mode !== "wheel") return;
    let f = 0;
    cards.forEach((_, i) => { if (Math.abs(at(i)) < Math.abs(at(f))) f = i; });
    if (f === front) return;
    front = f; clearTimeout(dwell);
    if (f < 0 || played.has(f) || !onScreen) return;
    dwell = setTimeout(() => { if (mode === "wheel" && front === f && onScreen) { played.add(f); fire(cards[f], "play"); } }, 200);
  };
  const quiet = () => { clearTimeout(dwell); front = -2; io?.disconnect(); io = null; pend = []; };
  new IntersectionObserver((h) => {
    const hit = h[h.length - 1];
    onScreen = hit.isIntersecting && hit.intersectionRatio >= 0.29; front = -2;
    if (!hit.isIntersecting && mode === "wheel") { clearTimeout(dwell); cards.forEach((_, i) => forget(i)); }
    watch();
  }, { threshold: [0, 0.3] }).observe(grid);
  // The list: each card plays as 40% of it shows, in order from the top, a beat apart, and again after it has left the screen
  const flush = () => {
    pend.sort((a, b) => a - b);
    for (const i of pend.splice(0)) { const now = performance.now(), t = Math.max(now, free); free = t + 140; setTimeout(() => { if (mode === "list") fire(cards[i], "play"); }, t - now); }
  };
  const sequence = () => {
    const gone = new Set(cards); // unrolled, every card is still to be drawn
    io = new IntersectionObserver((hits) => {
      for (const h of hits) {
        if (!h.isIntersecting) { if (!gone.has(h.target)) { gone.add(h.target); fire(h.target, "reset"); } }
        else if (h.intersectionRatio >= 0.39 && gone.delete(h.target)) pend.push(cards.indexOf(h.target));
      }
      flush();
    }, { threshold: [0, 0.4] });
    cards.forEach((c) => io.observe(c));
  };

  // Where a card sits on the drum at an angle from the front: down the face, leaning back, smaller and dimmer
  const pose = (deg) => {
    const c = Math.cos(deg * RAD);
    return { y: R * Math.sin(deg * RAD), s: 0.72 + 0.28 * c, rx: -deg * 0.5, o: clamp((c - 0.2) / 0.8) ** 1.3 };
  };
  const at = (i) => { let d = (i * step - angle) % 360; if (d > 180) d -= 360; if (d <= -180) d += 360; return d; };
  const put = (card, p, extra = "") => {
    card.style.transform = `translateY(${p.y.toFixed(1)}px) translateY(-50%) perspective(760px) rotateX(${p.rx.toFixed(2)}deg) ${extra} scale(${p.s.toFixed(4)})`;
    card.style.opacity = p.o.toFixed(3);
  };
  const draw = () => {
    cards.forEach((card, i) => {
      const d = at(i), p = pose(d);
      put(card, p);
      if (p.o < 0.01) forget(i);
      card.style.visibility = p.o < 0.01 ? "hidden" : "";
      card.style.zIndex = String(Math.round(100 * Math.cos(d * RAD)));
    });
    narrow(); watch();
  };
  const clear = () => cards.forEach((c) => { for (const k of ["transform", "opacity", "visibility", "zIndex"]) c.style[k] = ""; });

  // Free spin: the speed the finger left it with, bleeding away, and no stop to settle on
  const coast = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    angle += speed * dt; speed *= Math.exp(-dt / tau);
    const done = Math.abs(speed) <= 3;
    if (done && goal !== null) angle = goal; // a spin aimed at a card ends exactly on it
    draw();
    tick = mode === "wheel" && !done ? requestAnimationFrame(coast) : 0;
    if (done) { goal = null; tau = 0.6; }
  };
  const spin = (v, aim = null, t = 0.6) => { speed = v; goal = aim; tau = t; cancelAnimationFrame(tick); last = performance.now(); tick = requestAnimationFrame(coast); };
  const halt = () => { cancelAnimationFrame(tick); tick = 0; speed = 0; goal = null; tau = 0.6; };
  const run = (ms, frame) => new Promise((done) => {
    const t0 = performance.now();
    frame(0, 0); // the first pose now, so no frame shows the cards between two layouts
    const go = () => { const now = performance.now(), p = clamp((now - t0) / ms); frame(p, now - t0); if (p < 1) requestAnimationFrame(go); else done(); };
    requestAnimationFrame(go);
  });
  // Bring one card to the front, the short way round
  const face = (i, ms = 320) => { halt(); const from = angle, by = at(i); return run(ms, (p) => { angle = from + by * (1 - (1 - p) ** 3); draw(); }); };

  // Sized once per width: a phone's toolbar hides and shows as the page scrolls and changes the window's height each time, and
  // a wheel that followed it would jolt everything under it mid-scroll
  const size = () => { if (innerWidth === wide && H) return; wide = innerWidth; H = Math.min(420, Math.round(innerHeight * 0.5)); R = H * 0.46; grid.style.setProperty("--wheel-h", H + "px"); };
  // The page follows the cards only until the reader scrolls it themselves
  const follow = (top) => { if (!hands) scrollTo({ top, behavior: "instant" }); };
  for (const ev of ["touchstart", "wheel", "keydown"]) addEventListener(ev, () => { if (mode === "busy") hands = true; }, { passive: true, capture: true });
  const barH = () => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 64;
  // The list's own layout, read while the cards are in the flow
  const flow = () => ({ h: grid.offsetHeight, w: grid.offsetWidth, cards: cards.map((c) => ({ mid: c.offsetTop + c.offsetHeight / 2, h: c.offsetHeight })) });
  // A card in the list's flow, moved to y (its middle, in the grid) and turned like a card on the drum
  const place = (card, y, spot, p, z) => {
    card.style.transform = `translateY(${(y - spot.mid).toFixed(1)}px) perspective(760px) rotateX(${p.rx.toFixed(2)}deg) scale(${p.s.toFixed(4)})`;
    card.style.opacity = p.o.toFixed(3);
    card.style.visibility = p.o < 0.01 ? "hidden" : "";
    card.style.zIndex = String(z);
  };
  // The belt is rigid and has one spool, the drum, which always turns into the page over its top as it winds. Cards still wound
  // (k < 0, counted in cards from the spool) sit on the drum; the rest hang flat and straight below the spool line, the first service
  // nearest it, so the list reads in order. The arrow under it rides below the lowest card
  const T = 1250, K = 2.2, V = step * (n - 1) * K / (T / 1000); // the belt's run, its ease, and the drum's speed at its fast end
  row.style.setProperty("--shutter-t", T + "ms");
  function belt(list, wound, spool) {
    const m0 = list.cards[0].mid, w = Math.min(n - 1, Math.floor(wound)), next = Math.min(n - 1, w + 1);
    const out = lerp(list.cards[w].mid, list.cards[next].mid, wound - w) - m0; // how much of the belt the drum holds
    let low = H;
    cards.forEach((card, i) => {
      const k = i - wound, spot = list.cards[i];
      if (k >= 0) { const y = spool + spot.mid - m0 - out; place(card, y, spot, { s: 1, rx: 0, o: 1 }, 100 + n - i); low = Math.max(low, y + spot.h / 2); }
      else { const d = ((k * step - 180) % 360 + 360) % 360 - 180, q = pose(d); place(card, spool + q.y, spot, q, Math.round(100 * Math.cos(d * RAD))); }
    });
    grid.style.height = low.toFixed(1) + "px";
  }
  // The list as it lies in the page, read with the cards in its flow
  const lay = () => { clear(); grid.setAttribute("data-svc-live", "list"); grid.setAttribute("data-svc-busy", ""); return flow(); };

  // Unrolling: the drum turns on downward, only as far as brings the last service to the front, gathering the belt's speed, then pays
  // the belt out over its top, last service first, until the first service hangs at the top under the bar
  async function unroll() {
    mode = "busy"; halt(); dragged = false; hands = false;
    quiet(); hide(); played.clear();
    label(true); // the state is the list from the tap; the motion follows on its own
    grid.setAttribute("data-svc-busy", "");
    const end = (n - 1) * step, from = angle, to = end + Math.floor((from - end) / 360 + 1e-6) * 360, by = from - to;
    const t1 = by < 0.5 ? 0 : (2 * by / V) * 1000; // even speed-up, so the drum reaches the belt's speed as the belt starts
    const arrow = run(t1 + T, (p) => point(270 + 180 * smooth(p)));
    if (t1) await run(t1, (p) => { angle = lerp(from, to, p * p); draw(); });
    const list = lay(), m0 = list.cards[0].mid;
    shutter(true);
    const y0 = scrollY, y1 = Math.max(0, y0 + grid.getBoundingClientRect().top + m0 - list.cards[0].h / 2 - barH() - 16);
    await run(T, (p) => { const e = smooth(p); follow(lerp(y0, y1, e)); belt(list, (n - 1) * (1 - p) ** K, lerp(H / 2, m0, e)); });
    await arrow;
    clear(); grid.style.height = ""; grid.removeAttribute("data-svc-busy");
    row.removeAttribute("data-ease");
    mode = "list"; point(90); label();
    sequence();
  }

  // Rolling up: the same belt in reverse, first service first, faster as it winds, while the page returns to the heading; the drum's
  // speed when the last card is on carries it once round to a stop on the first service
  async function rollUp() {
    mode = "busy"; hands = false;
    quiet(); hide();
    label(false);
    const list = lay(), m0 = list.cards[0].mid, y0 = scrollY, y1 = Math.max(0, y0 + section.getBoundingClientRect().top - barH());
    shutter(false);
    await run(T, (p) => { const e = smooth(p); point(90 + 180 * e); follow(lerp(y0, y1, e)); belt(list, (n - 1) * p ** K, lerp(m0, H / 2, e)); });
    row.removeAttribute("data-ease");
    clear(); grid.style.height = ""; grid.removeAttribute("data-svc-busy");
    grid.setAttribute("data-svc-live", "wheel");
    mode = "wheel"; point(270); label();
    angle = (n - 1) * step; speed = V; front = -2; draw();
    spin(V, 720, (720 - angle) / V);
  }

  turn.addEventListener("click", () => { if (mode === "wheel") unroll(); else if (mode === "list") rollUp(); });

  // The finger on the drum: it turns as far as the finger moves along its face, and keeps the finger's speed on release
  let grip = null;
  grid.addEventListener("pointerdown", (e) => {
    if (mode !== "wheel" || (e.pointerType === "mouse" && e.button)) return;
    halt(); dragged = false;
    grip = { id: e.pointerId, y: e.clientY, t: e.timeStamp, moved: 0 };
  });
  grid.addEventListener("pointermove", (e) => {
    if (!grip || e.pointerId !== grip.id) return;
    const dy = e.clientY - grip.y, dt = Math.max(1, e.timeStamp - grip.t);
    grip.moved += Math.abs(dy);
    if (!dragged && grip.moved < 6) return;
    if (!dragged) { dragged = true; grid.setPointerCapture(e.pointerId); }
    const by = -dy / R / RAD;
    angle += by; speed = lerp(speed, by / dt * 1000, 0.5);
    grip.y = e.clientY; grip.t = e.timeStamp;
    draw();
  });
  const release = (e) => {
    if (!grip || e.pointerId !== grip.id) return;
    const still = e.timeStamp - grip.t > 90; grip = null;
    if (dragged && mode === "wheel") spin(still ? 0 : clamp(speed, -1400, 1400));
  };
  grid.addEventListener("pointerup", release);
  grid.addEventListener("pointercancel", release);
  // Before js/cases.js hears it: a drag opens nothing, and a card off to the side comes to the front before it can open
  grid.addEventListener("click", (e) => {
    if (mode === "busy") { e.preventDefault(); e.stopPropagation(); return; }
    if (mode !== "wheel") return;
    const i = cards.indexOf(e.target.closest(".svc"));
    if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation(); return; }
    if (i >= 0 && Math.abs(at(i)) > 18) { e.preventDefault(); e.stopPropagation(); face(i); }
  }, true);
  // Keyboard focus, or a link to one service, brings that card to the front
  grid.addEventListener("focusin", (e) => { const i = cards.indexOf(e.target.closest(".svc")); if (mode === "wheel" && i >= 0 && Math.abs(at(i)) > 18 && !grip) face(i, 200); });
  const aim = () => { const i = cards.findIndex((c) => "#" + c.id === location.hash); if (mode === "wheel" && i >= 0) { halt(); angle = i * step; draw(); } };
  addEventListener("hashchange", aim);

  // On only on a phone tall enough for the wheel, with motion allowed; anything else is the plain list
  const fit = () => {
    const want = phone.matches && !calm() && (innerWidth === wide && H ? H >= 300 : innerHeight * 0.5 >= 300);
    if (mode === "busy") return;
    if (want && mode === "off") { size(); grid.after(row); grid.setAttribute("data-svc-live", "wheel"); mode = "wheel"; angle = 0; point(270); label(); hide(); draw(); aim(); }
    else if (want && mode === "wheel") { size(); draw(); }
    else if (want) size();
    else if (mode !== "off") { halt(); quiet(); cards.forEach((c) => fire(c, "show")); clear(); grid.removeAttribute("data-svc-live"); grid.style.height = ""; row.remove(); row.removeAttribute("data-wide"); row.removeAttribute("data-ease"); mode = "off"; }
  };
  fit();
  document.fonts?.ready.then(narrow);
  phone.addEventListener("change", fit);
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", fit);
  addEventListener("resize", fit, { passive: true });
}

for (const grid of document.querySelectorAll('.svc-grid[data-svc-motion="wheel"]')) wheel(grid, [...grid.querySelectorAll(":scope > .svc")]);
