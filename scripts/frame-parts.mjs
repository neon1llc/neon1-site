// scripts/frame-parts.mjs - The site's bar, menu, and footer as strings, and the few rules of a stylesheet they meet, for the two files that
// carry them outside this site's own pages (scripts/not-found.mjs and scripts/site-frame.mjs).

import { homeFrame, page } from "./page-shell.mjs"

// A generated page's bar and menu (chrome), and its footer
export function chromeAndFooter(home) {
  const shell = page(homeFrame(home), { title: "", description: "", path: "/", main: "@MAIN@", kind: "page", generator: "" })
  const body = shell.slice(shell.indexOf(">", shell.indexOf("<body")) + 1, shell.indexOf("</body>"))
    .replace(/<script\b[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, "").replace(/^\s*\n/gm, "")
  const [before, rest] = body.split("@MAIN@")
  if (rest === undefined) throw new Error("page() no longer holds its main")
  // The page wraps main and the footer in one box, which the pages these go to build themselves
  const open = before.match(/<div class="([^"]*)">\s*<main\b[^>]*>\s*$/)
  if (!open) throw new Error("page() no longer wraps its main in a box")
  return { chrome: before.slice(0, open.index), footer: rest.replace(/^\s*<\/main>/, "").replace(/<\/div>\s*$/, "") }
}

// Comments stay with the sources: the copies are only what a browser needs
export const lean = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*\n/gm, "").replace(/^\s*\n/gm, "")

// A selector list's own selectors; a comma inside brackets belongs to its selector
export function selectors(list) {
  const out = [""]
  let depth = 0
  for (const c of list) {
    if (c === "(" || c === "[") depth++
    if (c === ")" || c === "]") depth--
    if (c === "," && !depth) out.push(""); else out[out.length - 1] += c
  }
  return out
}
// Only the rules whose selectors `keep` accepts, without the media queries left empty
export function prune(text, keep) {
  let out = "", at = 0
  for (let open = text.indexOf("{"); open >= 0; open = text.indexOf("{", at)) {
    let end = open + 1
    for (let depth = 1; depth; end++) depth += text[end] === "{" ? 1 : text[end] === "}" ? -1 : 0
    const head = text.slice(at, open).trim(), inner = text.slice(open + 1, end - 1)
    at = end
    if (/^@(media|supports|layer|container)/.test(head)) { const kept = prune(inner, keep); if (kept) out += `${head} {\n${kept}}\n` }
    else if (head.startsWith("@")) out += `${head} {${inner}}\n`
    else { const kept = selectors(head).filter(keep); if (kept.length) out += `${kept.join(",")} {${inner}}\n` }
  }
  return out
}
// A selector that can match in a page holding `text`: every class it needs is named there. A list in :is() or :where() needs only one of its own
export function usedIn(text) {
  const words = new Set(text.match(/[\w-]+/g))
  const has = (selector) => {
    let rest = selector.replace(/:(not|has)\([^()]*(\([^()]*\)[^()]*)*\)/g, "")
    for (let list; (list = rest.match(/:(?:is|where)\(([^()]*)\)/)); rest = rest.replace(list[0], "")) if (!selectors(list[1]).some(has)) return false
    return (rest.match(/\.[a-zA-Z][\w-]*/g) || []).every((name) => words.has(name.slice(1)))
  }
  return has
}
