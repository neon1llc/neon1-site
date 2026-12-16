// src/app/public/js/menu-style.js - Dev only: try the phone menu's other ways of opening (Plain, Curtain) beside the default, Draw.
// ?menu=plain|curtain|draw sets it and is kept in this browser (localStorage and sessionStorage), so a sign-in redirect or a new tab keeps it. Only the dev host and local runs honour it; on any other host
// (neon1.tech included) the choice is ignored and cleared, so the live site always draws.

export const MENU_STYLES = ["draw", "plain", "curtain"];
const KEY = "dev-menu-style";

export function menuSwitchAllowed(host) {
  return host === "dev.neon1.tech" || host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost");
}

export function chooseMenuStyle(allowed, search, stored) {
  if (!allowed) return "draw";
  const asked = new URLSearchParams(search).get("menu");
  for (const v of [asked, stored]) if (MENU_STYLES.includes(v)) return v;
  return "draw";
}

function set(style) {
  const root = document.documentElement;
  if (style === "draw") root.removeAttribute("data-menu"); else root.setAttribute("data-menu", style);
  for (const store of [() => localStorage, () => sessionStorage]) try { store().setItem(KEY, style); } catch { /* storage off: the choice lasts until reload */ }
}

/** Applies the choice and, on dev hosts only, adds the three-button control to the overlay. */
export function startMenuStyle(menu) {
  const allowed = menuSwitchAllowed(location.hostname);
  if (!allowed) { document.documentElement.removeAttribute("data-menu"); for (const store of [() => localStorage, () => sessionStorage]) try { store().removeItem(KEY); } catch { /* none */ } return; }
  let stored = null;
  for (const store of [() => localStorage, () => sessionStorage]) try { stored = stored || store().getItem(KEY); } catch { /* none */ }
  set(chooseMenuStyle(true, location.search, stored));
  if (!menu) return;
  const group = document.createElement("div");
  group.className = "menu-style-switch"; group.setAttribute("role", "group"); group.setAttribute("aria-label", "Menu motion (dev only)");
  const name = document.createElement("span");
  name.className = "menu-style-name"; name.setAttribute("aria-live", "polite");
  const say = () => { name.textContent = "motion: " + (document.documentElement.getAttribute("data-menu") || "draw"); };
  group.append(name);
  for (const s of MENU_STYLES) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = s;
    b.addEventListener("click", () => { set(s); say(); for (const x of group.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x.textContent === s)); });
    group.append(b);
  }
  const now = document.documentElement.getAttribute("data-menu") || "draw";
  for (const x of group.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x.textContent === now));
  say();
  menu.append(group);
}
