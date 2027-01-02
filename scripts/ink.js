// tools/ink.js - How high an icon stands beside its words, decided by the words and never by a person.
// One question: do the words have a capital or a number? Then the icon's middle goes on the middle of a capital ("A"), and otherwise on the
// middle of a lowercase letter ("m"). Necks, tails, underlines, symbols, and punctuation never count. neon1.css, "The middle line", does the placing.
// A page that is running: watchInk() marks each drawing as it appears. A page that is a file: ink-stamp.mjs writes the same marks into it.
// It reads only what both have (names, classes, text, parents), so one rule serves both, and line-check.mjs asks it what each drawing should be.


/** Which middle a run of words has: "A" for a capital's, "m" for a lowercase letter's */
export const inkOf = (words) => (/[\p{Lu}\p{Lt}\p{N}]/u.test(words) ? "A" : "m");

/** Everything that can stand beside words. The last ones draw in their own ::before or ::after, and carry the mark themselves */
export const DRAWN = "svg, input[type=checkbox], input[type=radio], .ink-x, .ink-box, .arr, .ink-before, .ink-list > li, .ext, .ext-end, .n1chat-ext, .n1chat-end, .n1-fold > summary";


/** The words a drawing stands among, or "" when it has none. A drawing in a link goes by the link's own words, wherever the link stands.
 * One loose in a sentence goes by the whole sentence. In a row of separate pieces (a name, a count, a date) it takes the first piece, the row's
 * name, so an icon and an arrow in one row always agree.
 * `itself` is a drawing in its own ::before or ::after.
 * Written whole, with nothing from outside it, because line-check.mjs sends it into the page */
export function inkWords(drawing, itself = false) {
  const LINE = /^(a|abbr|b|bdi|cite|code|em|i|kbd|mark|q|s|small|span|strong|sub|sup|time|u|var)$/, SKIP = /^(svg|script|style|template|noscript|select|textarea)$/;
  const has = (words) => /[\p{L}\p{N}]/u.test(words), is = (el, name) => el.classList.contains(name);
  const said = (node) => node.nodeType === 3 ? node.data : node.nodeType !== 1 || SKIP.test(node.localName) || node.hasAttribute("hidden") || /(^|\s)(sr|sr-only|visually-hidden)(\s|$)/.test(node.getAttribute("class") ?? "") ? "" : [...node.childNodes].map(said).join("");
  const own = (el) => has([...el.childNodes].map((n) => (n.nodeType === 3 ? n.data : "")).join(""));
  itself ||= ["ink-before", "ext", "ext-end", "n1chat-ext", "n1chat-end"].some((name) => is(drawing, name)) || /^(li|summary)$/.test(drawing.localName);
  // The nearest thing around it that says something. An .ink-x in a control with no words (an i, an X, a switch), or a check box in its label, belongs to the row it stands in
  let row = itself ? drawing : drawing.parentElement;
  while (row && !has(said(row))) { if (row.localName === "body" || (/^(a|button|label)$/.test(row.localName) && !is(drawing, "ink-x") && drawing.localName !== "input")) return ""; row = row.parentElement; }
  if (!row || row.localName === "body") return "";
  // A piece of a sentence: up to whatever holds the rest of it. A link's words are its own, and a button is never part of one
  for (let at = row; at.parentElement && LINE.test(at.localName) && at.localName !== "a" && !is(at, "btn"); at = at.parentElement) if (own(at.parentElement)) row = at.parentElement;
  if (own(row)) return said(row);
  return said([...row.childNodes].find((n) => has(said(n))));
}


/** Marks every drawing in `root` that has words, and takes the mark off one that lost them. Words the styles turn into capitals count as capitals */
export function markInk(root) {
  const marks = [], styled = typeof getComputedStyle === "function";
  for (const el of [...(root.matches?.(DRAWN) ? [root] : []), ...root.querySelectorAll(DRAWN)]) {
    const row = el.parentElement;
    // Text being written in is the editor's own: a mark put there reads as typing, and the editor draws its line again, forever
    if (!row || row.closest("svg, .ink-x, [contenteditable]")) continue;
    // A row that centers its boxes holds a plain icon, box, or arrow on its middle already. A plain one anywhere else is placed by whoever drew it
    const arrow = el.matches(".arr"), plain = (arrow || el.matches("svg, input, .ink-box")) && !el.matches(".ink-x"), s = plain && styled && getComputedStyle(row);
    const mid = plain && (el.localName === "input" || row.matches(".btn, .ink-mid") || (!!s && /flex|grid/.test(s.display) && !(s.display.includes("flex") && s.flexDirection.startsWith("column")) && (/center/.test(s.alignItems) || getComputedStyle(el).alignSelf === "center")));
    if (plain && !mid && !arrow) { marks.push([el, null, false]); continue; }
    const words = inkWords(el), turned = words && styled ? getComputedStyle(el.localName === "svg" ? row : el).textTransform : "";
    marks.push([el, !words ? null : turned === "uppercase" || turned === "capitalize" ? "A" : inkOf(turned === "lowercase" ? words.toLowerCase() : words), mid && (arrow || !!words)]);
  }
  for (const [el, mark, mid] of marks) {
    if (el.getAttribute("data-ink") !== mark) { if (mark) el.setAttribute("data-ink", mark); else el.removeAttribute("data-ink"); }
    if (el.hasAttribute("data-ink-mid") !== mid) el.toggleAttribute("data-ink-mid", mid);
  }
}


/** Keeps the marks true on a page whose words change. They are set before the browser paints, so nothing is seen to move */
export function watchInk(root = document.body) {
  new MutationObserver((all) => {
    const near = new Set();
    // Changed words can decide for a drawing anywhere in their row or sentence, so the row is read again, and a whole new part once
    for (const { target } of all) { let el = target.nodeType === 1 ? target : target.parentElement; for (let up = 0; el && up < 3 && el !== root && /^(a|b|em|i|small|span|strong)$/.test(el.localName); up++) el = el.parentElement; if (el?.isConnected && !el.closest("svg")) near.add(el); }
    for (const el of near) { let up = el.parentElement; while (up && !near.has(up)) up = up.parentElement; if (!up) markInk(el); }
  }).observe(root, { childList: true, characterData: true, subtree: true });
  markInk(root);
}
