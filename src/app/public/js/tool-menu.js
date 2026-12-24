// src/app/public/js/tool-menu.js - The menus of the document toolbar (js/fill.js): one button that opens a list of
// choices over the page, upward when the toolbar is at the foot of the screen and downward when it is at the top. The
// cursor stays in the document, so a phone's keyboard stays up. Keys follow the ARIA menu button pattern, as in Google
// Docs and Radix: Down, Up, or Enter opens it, the arrows move, Escape closes it.

const make = (tag, props = {}, kids = []) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
};

// below(): whether menus open downward. back(): puts the cursor back in the document
export function toolMenu({ below, back }) {
  const el = make("div", { className: "kc-menu", hidden: true });
  el.setAttribute("role", "menu");
  document.body.append(el);
  let from = null;
  const close = () => {
    if (!from) return;
    from.setAttribute("aria-expanded", "false");
    from = null;
    if (el.contains(document.activeElement)) back();
    el.hidden = true;
  };
  // Against the button it came from, inside what is on the screen, at its own size however far the reader has pinched in
  const place = () => {
    const v = window.visualViewport, k = v?.scale ?? 1, r = from.getBoundingClientRect(), down = below(), gap = 8 / k;
    const x = v?.offsetLeft ?? 0, y = v?.offsetTop ?? 0, w = v?.width ?? innerWidth, h = v?.height ?? innerHeight;
    el.style.maxHeight = `${(down ? y + h - r.bottom - 2 * gap : r.top - y - 2 * gap) * k}px`;
    const wide = el.offsetWidth / k, tall = el.offsetHeight / k;
    el.style.left = `${Math.max(x + gap, Math.min(r.left, x + w - wide - gap))}px`;
    el.style.top = `${down ? r.bottom + gap : r.top - gap - tall}px`;
    el.style.transform = k === 1 ? "" : `scale(${1 / k})`;
  };
  const items = () => [...el.querySelectorAll("button:not(:disabled)")];
  const open = (button, name, groups, keys) => {
    close();
    from = button;
    el.setAttribute("aria-label", name);
    el.classList.toggle("is-grouped", groups.length > 1);
    el.replaceChildren(...groups.map(([title, list]) => {
      const group = make("div", { className: "kc-menu-group" });
      if (title) {
        group.setAttribute("role", "group");
        group.setAttribute("aria-label", title);
        group.append(make("p", { className: "kc-menu-title", textContent: title, ariaHidden: "true" }));
      }
      for (const t of list) {
        const b = make("button", { type: "button", className: "kc-menu-item", tabIndex: -1, innerHTML: t.icon, disabled: t.can ? !t.can() : false });
        b.append(make("span", { textContent: t.label }));
        b.setAttribute("role", t.on ? "menuitemradio" : "menuitem");
        if (t.on) b.setAttribute("aria-checked", String(t.on()));
        b.addEventListener("click", () => { close(); t.run(); });
        group.append(b);
      }
      return group;
    }));
    el.hidden = false;
    el.scrollTop = 0;
    button.setAttribute("aria-expanded", "true");
    place();
    if (keys) (el.querySelector("[aria-checked=true]") ?? items()[0])?.focus({ preventScroll: true });
  };
  // A press never takes the cursor out of the document
  el.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") e.preventDefault(); });
  el.addEventListener("mousedown", (e) => e.preventDefault());
  el.addEventListener("keydown", (e) => {
    const list = items(), at = list.indexOf(document.activeElement), to = { ArrowDown: at + 1, ArrowUp: at - 1, ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: -1 }[e.key];
    if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); const b = from; close(); if (e.key === "Escape") b.focus(); }
    else if (to !== undefined) { e.preventDefault(); list.at(to % list.length)?.focus(); }
  });
  document.addEventListener("pointerdown", (e) => { if (from && !el.contains(e.target) && !from.contains(e.target)) close(); }, true);
  document.addEventListener("keydown", (e) => { if (from && e.key === "Escape" && !el.contains(e.target)) { e.preventDefault(); close(); } });
  addEventListener("resize", close);
  for (const type of ["resize", "scroll"]) window.visualViewport?.addEventListener(type, () => { if (from) place(); });
  addEventListener("scroll", () => { if (from && below()) place(); }, { passive: true });
  return {
    el, close,
    // Makes a toolbar button open a menu: groups of { label, icon, run, can, on }, each group [title or null, items]
    on(button, name, groups) {
      button.setAttribute("aria-haspopup", "menu");
      button.setAttribute("aria-expanded", "false");
      button.classList.add("has-menu");
      button.addEventListener("click", (e) => { if (from === button) close(); else open(button, name, groups, e.detail === 0); });
      button.addEventListener("keydown", (e) => { if (["ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); open(button, name, groups, true); } });
    },
  };
}
