// src/app/public/js/svc-motion.js - The service cards on a phone (css/svc-motion.css): a wheel the finger spins freely,
// and an arrow under it that unrolls the wheel into the plain list and rolls it back up. The cards stay where they are
// in the page, so without this script, with reduced motion, or on a short screen they are the readable list.

const phone = matchMedia("(max-width: 640px)");
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, p) => a + (b - a) * p;
const RAD = Math.PI / 180;
// A drop that overshoots and settles, and the swing that dies away with it
const spring = (u) => 1 - Math.exp(-5.2 * u) * Math.cos(9.5 * u);
const sway = (u) => Math.exp(-4.2 * u) * Math.sin(11 * u);

function wheel(grid, cards) {
  const n = cards.length, step = 360 / n, section = grid.closest("section");
  let mode = "off", angle = 0, speed = 0, tick = 0, last = 0, H = 0, R = 0, dragged = false;

  // The arrow, made here so a page without the script has no dead button
  const row = document.createElement("div");
  row.className = "svc-turn-row";
  row.innerHTML = '<button class="chip arrow svc-turn" type="button" aria-controls="' + grid.id + '"><span class="arr" aria-hidden="true"></span></button>';
  const turn = row.firstChild;
  const label = () => { const open = mode === "list"; turn.setAttribute("aria-expanded", String(open)); turn.setAttribute("aria-label", open ? "Roll the services back up" : "Show all services as a list"); };
  const point = (deg) => turn.style.setProperty("--turn", deg + "deg");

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
  const draw = () => cards.forEach((card, i) => {
    const d = at(i), p = pose(d);
    put(card, p);
    card.style.visibility = p.o < 0.01 ? "hidden" : "";
    card.style.zIndex = String(Math.round(100 * Math.cos(d * RAD)));
  });
  const clear = () => cards.forEach((c) => { for (const k of ["transform", "opacity", "visibility", "zIndex", "transformOrigin"]) c.style[k] = ""; });

  // Free spin: the speed the finger left it with, bleeding away, and no stop to settle on
  const coast = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    angle += speed * dt; speed *= Math.exp(-dt / 0.6);
    draw();
    tick = mode === "wheel" && Math.abs(speed) > 3 ? requestAnimationFrame(coast) : 0;
  };
  const spin = (v) => { speed = v; cancelAnimationFrame(tick); last = performance.now(); tick = requestAnimationFrame(coast); };
  const run = (ms, frame) => new Promise((done) => {
    const t0 = performance.now();
    frame(0, 0); // the first pose now, so no frame shows the cards between two layouts
    const go = (now) => { const p = clamp((now - t0) / ms); frame(p, now - t0); if (p < 1) requestAnimationFrame(go); else done(); };
    requestAnimationFrame(go);
  });
  // Bring one card to the front, the short way round
  const face = (i, ms = 320) => { cancelAnimationFrame(tick); tick = 0; speed = 0; const from = angle, by = at(i); return run(ms, (p) => { angle = from + by * (1 - (1 - p) ** 3); draw(); }); };

  const size = () => { H = Math.min(420, Math.round(innerHeight * 0.5)); R = H * 0.46; grid.style.setProperty("--wheel-h", H + "px"); };
  // The list's own layout, read while the cards are in the flow
  const flow = () => ({ h: grid.offsetHeight, w: grid.offsetWidth, cards: cards.map((c) => ({ mid: c.offsetTop + c.offsetHeight / 2, h: c.offsetHeight })) });
  // A card part-way between the drum (p 0) and its place in the list (p 1), hung by a corner so it can swing
  const hang = (card, i, from, spot, p, swing, w) => {
    const s = lerp(from.s, 1, p), left = i % 2 === 0;
    card.style.transformOrigin = `${left ? 0 : 100}% 0`;
    card.style.transform = `translate(${((left ? 1 : -1) * (1 - s) * w / 2).toFixed(1)}px, ${((H / 2 + from.y - spot.mid) * (1 - p) + (1 - s) * spot.h / 2).toFixed(1)}px) perspective(760px) rotateX(${(from.rx * (1 - p) + swing * 16).toFixed(2)}deg) rotate(${((left ? 1 : -1) * swing * 3.4).toFixed(2)}deg) scale(${s.toFixed(4)})`;
    card.style.opacity = clamp(lerp(from.o, 1, p * 2.2)).toFixed(3);
    card.style.visibility = "";
    card.style.zIndex = String(n - i);
    return spot.mid + spot.h / 2 + (H / 2 + from.y - spot.mid) * (1 - p);
  };
  // Where the belt leaves the drum: a card in view starts where it is, one round the back starts under the wheel
  const start = (i) => { const d = i * step; return d <= 90 ? pose(d) : { ...pose(96), o: 0 }; };

  // The arrow turns for exactly as long as the cards take
  async function unroll() {
    mode = "busy"; cancelAnimationFrame(tick); tick = 0; dragged = false;
    grid.setAttribute("data-svc-busy", "");
    // Spin on, upward, until the first service is at the front again, gathering speed into the drop
    const from = angle, to = Math.ceil((from + 40) / 360) * 360, t1 = clamp((to - from) / 520, 0.25, 0.75) * 1000, t2 = 1350, T = t1 + t2;
    const arrow = run(T, (p) => point(90 + 180 * (p * p * (3 - 2 * p))));
    await run(t1, (p) => { angle = lerp(from, to, p ** 1.7); draw(); });
    angle = 0;
    clear(); grid.setAttribute("data-svc-live", "list");
    const list = flow();
    grid.style.height = H + "px";
    const above = cards.map((_, i) => (at(i) < 0 ? pose(at(i)) : null));
    // The cut is above the first card: the page settles with it under the bar and the belt falls below it
    const y0 = scrollY, top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 64;
    const y1 = Math.max(0, y0 + grid.getBoundingClientRect().top + list.cards[0].mid - list.cards[0].h / 2 - top - 16);
    await run(t2, (p, ms) => {
      scrollTo({ top: lerp(y0, y1, 1 - (1 - clamp(p * 1.6)) ** 3), behavior: "instant" });
      // The arrow rides under the lowest card of the belt
      let low = H;
      cards.forEach((card, i) => {
        const u = clamp((ms - i * 85) / (t2 - (n - 1) * 85));
        // Not yet let go: a card still on the upper face fades where it sits, then comes off the bottom with the rest
        if (u === 0 && above[i]) { hang(card, i, { ...above[i], o: above[i].o * clamp(1 - ms / 220) }, list.cards[i], 0, 0, list.w); return; }
        low = Math.max(low, hang(card, i, start(i), list.cards[i], u === 1 ? 1 : spring(u), u === 1 ? 0 : sway(u), list.w));
      });
      grid.style.height = low.toFixed(1) + "px";
    });
    await arrow;
    clear(); grid.style.height = ""; grid.removeAttribute("data-svc-busy");
    mode = "list"; point(270); label();
  }

  async function rollUp() {
    mode = "busy";
    const list = flow(), T = 1150, y0 = scrollY, y1 = Math.max(0, y0 + section.getBoundingClientRect().top - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 64));
    grid.setAttribute("data-svc-busy", ""); grid.style.height = list.h + "px";
    angle = 0;
    await run(T, (p, ms) => {
      const e = p * p * (3 - 2 * p);
      point(270 + 180 * e);
      scrollTo({ top: lerp(y0, y1, e), behavior: "instant" });
      // The far end of the belt goes first, each card speeding up as the drum takes it, the arrow riding under the lowest
      let low = H;
      cards.forEach((card, i) => { const u = clamp((ms - (n - 1 - i) * 60) / (T - (n - 1) * 60)); low = Math.max(low, hang(card, i, start(i), list.cards[i], 1 - u * u, 0, list.w)); });
      grid.style.height = Math.min(low, list.h).toFixed(1) + "px";
    });
    clear(); grid.style.height = ""; grid.removeAttribute("data-svc-busy");
    grid.setAttribute("data-svc-live", "wheel");
    mode = "wheel"; point(90); label();
    // The speed of the roll carries into one more turn of the drum, which coasts to a stop on the first service
    angle = -360; draw(); spin(360 / 0.6);
  }

  turn.addEventListener("click", () => { if (mode === "wheel") unroll(); else if (mode === "list") rollUp(); });

  // The finger on the drum: it turns as far as the finger moves along its face, and keeps the finger's speed on release
  let grip = null;
  grid.addEventListener("pointerdown", (e) => {
    if (mode !== "wheel" || (e.pointerType === "mouse" && e.button)) return;
    cancelAnimationFrame(tick); tick = 0; speed = 0; dragged = false;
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
  const aim = () => { const i = cards.findIndex((c) => "#" + c.id === location.hash); if (mode === "wheel" && i >= 0) { cancelAnimationFrame(tick); tick = 0; speed = 0; angle = i * step; draw(); } };
  addEventListener("hashchange", aim);

  // On only on a phone tall enough for the wheel, with motion allowed; anything else is the plain list
  const fit = () => {
    const want = phone.matches && !calm() && innerHeight * 0.5 >= 300;
    if (mode === "busy") return;
    if (want && mode === "off") { size(); grid.after(row); grid.setAttribute("data-svc-live", "wheel"); mode = "wheel"; angle = 0; point(90); label(); draw(); aim(); }
    else if (want && mode === "wheel") { size(); draw(); }
    else if (want) size();
    else if (mode !== "off") { cancelAnimationFrame(tick); tick = 0; clear(); grid.removeAttribute("data-svc-live"); grid.style.height = ""; row.remove(); mode = "off"; }
  };
  fit();
  phone.addEventListener("change", fit);
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", fit);
  addEventListener("resize", fit, { passive: true });
}

for (const grid of document.querySelectorAll('.svc-grid[data-svc-motion="wheel"]')) wheel(grid, [...grid.querySelectorAll(":scope > .svc")]);
