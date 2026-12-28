// scale-audit.mjs - Finds what breaks the size rules on a rendered page (docs/DESIGN.md, "Size, margins, and text roles"):
//   scale    a text or an icon that ignores a size setting, or follows the wrong one
//   margin   something that crosses the side margins of a desktop window
//   order    a small text under a title that is as large as the title or larger
// Give it a Playwright page that is already open: `await auditPage(page, { ignore: ".art" })` returns a list of plain sentences, empty when all is well.
// Prior art: axe-core (rules run in the page, a list of findings back).

/** Runs in the page: every text and icon, with its size and what it should follow */
function collect(ignore) {
  const FRAME = ".n1-bar, .top, .side, .tabbar, .menu, footer, [data-ctl-scope], .n1chat-launch, .pill-slot, .rainctl";
  const PAGE = "main, [data-content], dialog, [role=dialog], [popover]";
  const CONTROL = "button:not([data-content]), input, select, textarea, .btn, .icon-btn, [role=tab], [role=button], [role=menuitem], [data-ctl]";
  const seen = [];
  for (const e of document.querySelectorAll("body *")) {
    const svg = e.localName === "svg";
    if ((!svg && e.closest("svg")) || e.closest(`script, style, noscript, [data-scale-exempt]${ignore ? ", " + ignore : ""}`)) continue;
    const field = e.matches("input:not([type=file], [type=hidden], [type=checkbox], [type=radio]), select, textarea");
    if (!svg && !field && ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    const near = e.closest(`${FRAME}, ${PAGE}`);
    const shown = r.width > 1 && r.height > 1 && cs.visibility !== "hidden" && !(cs.clipPath || "").startsWith("inset(50%");
    const cls = typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/)[0] : "";
    const up = e.parentElement, upCls = typeof up.className === "string" && up.className.trim() ? "." + up.className.trim().split(/\s+/)[0] : up.localName;
    seen.push(!shown || !near ? null : {
      svg, size: svg ? r.width : parseFloat(cs.fontSize), name: `${upCls} > ${e.localName}${cls}`, text: (e.textContent || e.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 28),
      kind: near.matches(PAGE) ? (e.closest(CONTROL) && near.contains(e.closest(CONTROL)) ? "control" : "page") : "frame",
    });
  }
  return seen;
}

/** Runs in the page: what stands in the side margins. Backgrounds, full-width art, and what is fixed to a corner may */
function outside(ignore) {
  const side = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--side-px")) || (() => { const d = document.createElement("div"); d.style.cssText = "position:absolute;width:var(--side)"; document.body.append(d); const w = d.getBoundingClientRect().width; d.remove(); return w; })();
  const out = new Set(), vw = document.documentElement.clientWidth;
  const range = document.createRange();
  for (const e of document.querySelectorAll("body *")) {
    if (e.closest(`script, style, noscript, canvas, dialog, [popover], [aria-hidden=true]${ignore ? ", " + ignore : ""}`) || (e.localName !== "svg" && e.closest("svg"))) continue;
    const own = e.matches("svg, img, input, select, textarea, button, .btn") ? e.getBoundingClientRect() : null;
    const words = [...e.childNodes].filter((n) => n.nodeType === 3 && n.data.trim());
    if (!own && !words.length) continue;
    const cs = getComputedStyle(e); if (cs.visibility === "hidden" || (cs.clipPath || "").startsWith("inset(50%")) continue;
    let fixed = false; for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.position === "fixed" && p.getBoundingClientRect().width < vw * .5) { fixed = true; break; } if (p !== e && c.overflowX !== "visible" && c.overflowX !== "clip" && p.scrollWidth > p.clientWidth + 1) { fixed = true; break; } }
    if (fixed) continue;
    const boxes = own ? [own] : words.flatMap((n) => { range.selectNodeContents(n); return [...range.getClientRects()]; });
    for (const b of boxes) if (b.width > 1 && b.height > 1 && b.right > 0 && (b.left < side - 2 || b.right > vw - side + 2)) out.add(`${e.localName}${typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/)[0] : ""} "${(e.textContent || "").trim().slice(0, 24)}" reaches ${Math.round(Math.min(b.left, vw - b.right))}px from the edge; the margin is ${Math.round(side)}px`);
  }
  return [...out];
}

/** Runs in the page: a title and the first text after it in the same block */
function order(ignore) {
  const out = new Set(), size = (e) => parseFloat(getComputedStyle(e).fontSize);
  for (const h of document.querySelectorAll("main :is(h1, h2, h3, h4), [data-content] :is(h1, h2, h3, h4)")) {
    const n = h.nextElementSibling;
    if (!n || (ignore && h.closest(ignore)) || !n.matches("p, small, span") || !h.offsetWidth || !n.offsetWidth) continue;
    const titled = Math.max(size(h), ...[...h.querySelectorAll("*")].map(size));
    if (size(n) > titled + .1) out.add(`"${h.textContent.trim().slice(0, 28)}" (${titled.toFixed(1)}px) is smaller than the text under it (${size(n).toFixed(1)}px)`);
  }
  return [...out];
}

const setSizes = (page, controls, content) => page.evaluate(([a, b]) => { const s = document.documentElement.style; s.setProperty("--ctl-user", a); s.setProperty("--content-user", b); }, [controls, content]);

/** What a control on the page follows: --ctl-in in neon1.css */
const onPage = (controls, content) => Math.min(controls * Math.max(1, content), Math.max(controls, content, 1));

/** Every broken rule on an open page. `ignore` is a selector for drawings and print sheets that keep their own size; `margins: false` for a page with no column */
export async function auditPage(page, { ignore = "", margins = true, settle = 350 } = {}) {
  const found = [], read = async (controls, content) => { await setSizes(page, controls, content); await page.waitForTimeout(settle); return page.evaluate(collect, ignore); };
  const base = await read(1, 1);
  for (const [controls, content] of [[1.5, 1], [1, 1.5], [.5, 1.5], [1.5, .5]]) {
    const now = await read(controls, content), want = { frame: controls, page: content, control: onPage(controls, content) }, wrong = new Map();
    base.forEach((b, i) => {
      const n = now[i]; if (!b || !n || n.name !== b.name) return;
      const got = n.size / b.size; if (Math.abs(got - want[b.kind]) <= .1 * want[b.kind] + .03) return;
      const key = `${b.name} (${b.kind}${b.svg ? " icon" : ""}) is ${got.toFixed(2)} times its size, not ${want[b.kind]}`; wrong.set(key, wrong.get(key) || b.text);
    });
    for (const [k, t] of wrong) found.push(`scale ${controls * 100}/${content * 100}: ${k}${t ? ` "${t}"` : ""}`);
    if (margins) for (const m of await page.evaluate(outside, ignore)) found.push(`margin ${controls * 100}/${content * 100}: ${m}`);
    for (const o of await page.evaluate(order, ignore)) found.push(`order ${controls * 100}/${content * 100}: ${o}`);
  }
  await setSizes(page, 1, 1); await page.waitForTimeout(settle);
  if (margins) for (const m of await page.evaluate(outside, ignore)) found.push(`margin 100/100: ${m}`);
  for (const o of await page.evaluate(order, ignore)) found.push(`order 100/100: ${o}`);
  return found;
}
