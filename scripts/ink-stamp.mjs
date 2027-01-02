#!/usr/bin/env node
// tools/ink-stamp.mjs - Writes each drawing's mark (data-ink, see ink.js) into pages that are files, so a fixed page needs no script and nothing moves as it loads.
// Usage: node ink-stamp.mjs [--check] page.html ...   or, in a build, `html = stampInk(html)`.
// --check changes nothing and fails on a page whose marks are missing or no longer match its words.
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { inkOf, inkWords } from "./ink.js";

const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/, RAW = /^(script|style|textarea|title)$/;
const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", copy: "\u00a9", apos: "'" };
const plain = (text) => text.replace(/&(#x?[\da-f]+|\w+);/gi, (all, name) => name[0] === "#" ? String.fromCodePoint(/^#x/i.test(name) ? parseInt(name.slice(2), 16) : +name.slice(1)) : ENTITY[name] ?? "");

// Just enough of a page for ink.js: names, attributes, text, and what holds what
class Piece {
  constructor(localName, parentElement, attributes, at, end) { Object.assign(this, { nodeType: 1, localName, parentElement, attributes, at, end, childNodes: [] }); this.classList = { contains: (name) => this.names.includes(name) }; }
  get names() { return (this.getAttribute("class") ?? "").split(/\s+/); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
}
const centered = (el) => !el.names.includes("ink-x") && ["btn", "ink-mid"].some((name) => el.parentElement?.names.includes(name));
const drawn = (el) => {
  for (let up = el.parentElement; up; up = up.parentElement) if (up.localName === "svg") return false;
  return (el.localName === "svg" && centered(el)) || ["ink-x", "arr", "ink-before", "ext", "ext-end", "n1chat-ext", "n1chat-end"].some((name) => el.names.includes(name)) || (el.localName === "li" && !!el.parentElement?.names.includes("ink-list")) || (el.localName === "summary" && !!el.parentElement?.names.includes("n1-fold"));
};

/** The page with every drawing's mark set from its words. `capitals` names classes whose words the styles turn into capitals */
export function stampInk(html, { capitals = [] } = {}) {
  const top = new Piece("body", null, new Map(), 0, 0), found = [];
  let inside = top, last = 0;
  const token = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
  for (let m; (m = token.exec(html));) {
    if (m.index > last) inside.childNodes.push({ nodeType: 3, data: plain(html.slice(last, m.index)) });
    last = token.lastIndex;
    const name = m[2]?.toLowerCase();
    if (!name) continue;
    if (m[1]) { for (let up = inside; up && up !== top; up = up.parentElement) if (up.localName === name) { inside = up.parentElement; break; } continue; }
    // A new item or paragraph ends the one before it, where a page leaves the end tag out
    if (/^(li|p|dt|dd|tr|td|th|option)$/.test(name) && inside.localName === name) inside = inside.parentElement;
    const attributes = new Map([...m[3].matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)].map(([, key, a, b, c]) => [key.toLowerCase(), a ?? b ?? c ?? ""]));
    const el = new Piece(name, inside, attributes, m.index, token.lastIndex);
    inside.childNodes.push(el);
    if (drawn(el)) found.push(el);
    if (RAW.test(name)) { const shut = html.toLowerCase().indexOf(`</${name}`, last); if (shut < 0) break; token.lastIndex = last = shut; inside = el; } else if (!m[4] && !VOID.test(name)) inside = el;
  }
  const turned = (el) => { for (let up = el; up; up = up.parentElement) if (capitals.some((name) => up.names.includes(name))) return true; return false; };
  let out = "", from = 0;
  for (const el of found.sort((a, b) => a.at - b.at)) {
    const words = inkWords(el), tag = html.slice(el.at, el.end).replace(/\s+data-ink(-mid)?="[^"]*"/g, "");
    out += html.slice(from, el.at) + (words ? tag.replace(/^<[\w:-]+/, (open) => `${open} data-ink="${turned(el) ? "A" : inkOf(words)}"${(el.localName === "svg" || el.names.includes("arr")) && centered(el) ? ' data-ink-mid=""' : ""}`) : tag);
    from = el.end;
  }
  return out + html.slice(from);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), check = args.includes("--check"), files = args.filter((a) => !a.startsWith("--")), stale = [];
  if (!files.length || args.some((a) => a.startsWith("--") && a !== "--check")) {
    console.error("Usage: node ink-stamp.mjs [--check] page.html ...");
    process.exit(2);
  }
  for (const file of files) { const was = readFileSync(file, "utf8"), now = stampInk(was); if (now !== was) { stale.push(file); if (!check) writeFileSync(file, now); } }
  if (check && stale.length) { console.error(`icon heights no longer match the words in ${stale.join(", ")}; run ink-stamp.mjs on them`); process.exit(1); }
  console.log(`ink: ${stale.length ? `${stale.length} marked again` : "ok"}`);
}
