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
  slot.append(btn, cap); top.prepend(slot);

  // Right edge of the bar's last control (the mode switch; the menu button on a phone) and the logo's left edge, so the pill and its words line up with them
  const place = () => {
    const bar = document.querySelector(".n1-bar"); if (!bar) return;
    const w = root.clientWidth;
    let right = 0;
    for (const e of bar.querySelectorAll(".theme-sw, #menuBtn")) { const r = e.getBoundingClientRect(); if (r.width > 0) right = Math.max(right, r.right); }
    const logo = bar.querySelector(".n1-logo")?.getBoundingClientRect();
    if (right) slot.style.setProperty("--pill-r", (w - right) + "px");
    if (logo) slot.style.setProperty("--pill-l", logo.left + "px");
  };
  new ResizeObserver(place).observe(document.body);
  document.fonts?.ready.then(place);
  place();

  let kind = "";
  const show = () => {
    const k = API.get() === "matrix" ? "blue" : "red";
    if (k === kind) return;
    kind = k; btn.classList.remove("ready", "armed", "pill-red", "pill-blue"); btn.classList.add("pill-" + k);
    cap.textContent = WORDS[k]; btn.setAttribute("aria-label", NAME[k]);
    place();
    requestAnimationFrame(() => requestAnimationFrame(() => btn.classList.add("ready")));
  };
  show();
  document.addEventListener("n1:theme", () => { remember(); if (!busy) show(); });

  // Touch: the first tap is the hover state, the second switches; a tap elsewhere or a scroll puts it back
  let pointer = "mouse", timer = 0;
  btn.addEventListener("pointerdown", (e) => { pointer = e.pointerType || "mouse"; });
  const disarm = () => { btn.classList.remove("armed"); clearTimeout(timer); };
  document.addEventListener("pointerdown", (e) => { if (!btn.contains(e.target)) disarm(); });
  addEventListener("scroll", disarm, { passive: true });

  let busy = false;
  const ripple = (x, y, delay) => {
    const ring = document.createElement("div"); ring.className = "pill-ring"; document.body.append(ring);
    const far = Math.min(3.4, Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 2.2 / 600);
    const a = ring.animate([{ transform: `translate(${x}px, ${y}px) scale(.06)`, opacity: .9 }, { offset: .6, opacity: .35 }, { transform: `translate(${x}px, ${y}px) scale(${far})`, opacity: 0 }], { duration: 1500, delay, easing: "cubic-bezier(.2,.6,.3,1)", fill: "both" });
    a.finished.then(() => ring.remove(), () => ring.remove());
  };
  const go = async () => {
    if (busy) return; busy = true; disarm();
    const toMatrix = kind === "red", r = btn.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const swap = () => { root.dataset.pill = "1"; API.set(toMatrix ? "matrix" : lastTheme()); delete root.dataset.pill; };
    if (still.matches || root.dataset.motion === "off") { swap(); busy = false; show(); return; }
    const wash = document.createElement("div"); wash.className = "pill-wash " + (toMatrix ? "wake" : "sleep");
    wash.style.setProperty("--ox", (x / innerWidth * 100) + "%"); wash.style.setProperty("--oy", (y / innerHeight * 100) + "%");
    document.body.append(wash);
    ripple(x, y, 0); ripple(x, y, 180);
    const peak = toMatrix ? .72 : .86;
    await wash.animate([{ opacity: 0 }, { opacity: peak }], { duration: 420, easing: "ease-in", fill: "forwards" }).finished.catch(() => {});
    swap();
    await new Promise((res) => setTimeout(res, 60));
    await wash.animate([{ opacity: peak }, { opacity: 0 }], { duration: 760, easing: "ease-out", fill: "forwards" }).finished.catch(() => {});
    wash.remove(); busy = false; show();
  };
  btn.addEventListener("click", () => {
    if (pointer === "touch" && !btn.classList.contains("armed")) { btn.classList.add("armed"); timer = setTimeout(disarm, 6000); return; }
    go();
  });
}
