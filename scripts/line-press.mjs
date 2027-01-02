// tools/line-press.mjs - Opens what a page keeps closed, for line-check.mjs: panels, menus, dialogs, folds, messages, a form's errors, a chat's answer.
// An icon that appears only after a press is on no page as it loads, so a check that only loads pages says nothing about it. Neo's open panel was one,
// until January 2, 2027.
// Nothing is listed by name. Every button and fold is pressed once for each kind, wherever it first appears, and so is each new one that a press brings.
// Every press starts from the page as it loads, with what the browser had saved for it at first, so none depends on the one before. So each lane needs a
// browser context of its own.
// Usage, as a lane of lineRun: `presses(page, [[name, async () => page], ...], { seen: new Set() })`. Lanes of one window share `seen`, so a control on
// every page is pressed once. What it can't reach is returned in `missed`.

const PRESS = "button, summary, [role=button], [role=menuitem], [role=menuitemradio], [role=option], [role=tab], [role=switch], [popovertarget], a[href^='#']:not([href='#'])";
/** Presses that leave, or end the sign-in every other screen needs */
const LEAVES = /\b(sign|log) ?out\b|^print\b|full ?screen/i;


// Runs in the page: every control that can be pressed, with a name that is the same wherever the same control appears. A shadow root's are counted too
function controls(PRESS) {
  const all = (root) => [...root.querySelectorAll("*")].flatMap((el) => [...(el.matches(PRESS) ? [el] : []), ...(el.shadowRoot ? all(el.shadowRoot) : [])]);
  const words = (el) => (el.getAttribute("aria-label") ?? el.textContent).trim().replace(/\s+/g, " ");
  const path = (el) => { const out = []; for (let n = el, i = 0; n && n.nodeType === 1 && i < 4; n = n.parentElement, i++) out.unshift(n.localName + [...n.classList].filter((c) => !/^(is-|on$|active|open)/.test(c)).slice(0, 2).map((c) => `.${c}`).join("")); return out.join(" > "); };
  // A window over the page keeps what is under it out of reach
  const top = [...document.querySelectorAll("dialog:modal")].pop();
  const list = all(document);
  window.__press = list;
  return list.map((el, i) => ({ el, i })).filter(({ el }) => !el.disabled && el.getAttribute("aria-disabled") !== "true" && !el.closest("[inert]") && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().width > 1 && (!top || top.contains(el)))
    // One of a list of like rows stands for them all: numbers and names are left out of its name. A bar's menus stand in a list too, and each holds something else
    .map(({ el, i }) => { const label = words(el).slice(0, 60); return { i, label, kind: `${path(el)} ${el.closest("li, tr, article, [role=option], [role=row]") && !el.closest("header, nav") ? "" : label.replace(/\d+/g, "#")}` }; });
}


async function press(page, kind) {
  // A list can still be loading on a second visit
  let at;
  for (let tries = 0; !at && tries < 10; tries++) { if (tries) await page.waitForTimeout(200); at = (await page.evaluate(controls, PRESS)).find((c) => c.kind === kind); }
  if (!at) return false;
  const el = (await page.evaluateHandle((i) => window.__press[i], at.i)).asElement();
  await el.evaluate((n) => n.scrollIntoView({ block: "center", behavior: "instant" }));
  // What stands over it is often its own label or a moving part, so the press is given to the control itself when a pointer can't land
  await el.click({ timeout: 1500 }).catch(() => el.evaluate((n) => n.click()));
  return true;
}


/** A lane for lineRun: each screen's closed parts, opened one at a time. `deep` is how many presses in a row it follows; `skip` leaves controls out by name */
export async function* presses(page, screens, { seen = new Set(), missed = [], deep = 2, wait = 450, skip } = {}) {
  // What a press saved is put back as the next page starts, before its scripts run: a page writes its state once more on its way out
  await page.addInitScript(() => {
    window.print = () => {};
    if (!window.name.startsWith("line-press")) return;
    const [local, session, bases] = JSON.parse(window.name.slice(10)); window.name = "";
    for (const [store, was] of [[localStorage, local], [sessionStorage, session]]) { store.clear(); for (const [k, v] of Object.entries(was)) store.setItem(k, v); }
    for (const name of bases) indexedDB.deleteDatabase(name);
  });
  let cookies, stores;
  const again = async (show) => {
    if (stores) { await page.evaluate(async (was) => { window.name = `line-press${JSON.stringify([...was, (await indexedDB.databases()).map((d) => d.name)])}`; }, stores).catch(() => {}); await page.context().clearCookies(); await page.context().addCookies(cookies); }
    await show();
    if (!stores) { cookies = await page.context().cookies(); stores = await page.evaluate(() => [{ ...localStorage }, { ...sessionStorage }]); }
  };
  // "Leave without saving?" is answered yes: no would keep the page, and the next one would never open (Safari's engine then waits for good)
  page.on("dialog", (d) => (d.type() === "beforeunload" ? d.accept() : d.dismiss()).catch(() => {}));
  page.on("popup", (p) => p.close().catch(() => {}));
  const fresh = async () => (await page.evaluate(controls, PRESS)).filter((c) => !seen.has(c.kind) && !LEAVES.test(c.label) && !skip?.test(c.kind) && seen.add(c.kind));
  for (const [name, show] of screens) {
    let next = [];
    try { await again(show); next = (await fresh()).map((c) => [c]); } catch { continue; } // the plain run reports a screen that doesn't open
    for (let chain = next.shift(); chain; chain = next.shift()) {
      const where = `${name}, ${chain.map((c) => `"${c.label}"`).join(" then ")} pressed`;
      let went = false;
      try {
        await again(show);
        for (const c of chain) { went = await press(page, c.kind); if (!went) break; await page.waitForTimeout(wait); }
      } catch { went = false; }
      if (!went) { missed.push(where); continue; }
      yield [where, async () => page];
      if (chain.length < deep) try { next.push(...(await fresh()).map((c) => [...chain, c])); } catch { /* it opened another site's page */ }
    }
  }
}
