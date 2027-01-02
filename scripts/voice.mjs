#!/usr/bin/env node

// scripts/voice.mjs - Fails when a page outside About names neon1's owner or speaks as "I", apart from a post or Knowledge Center page under a byline.
// Usage: node scripts/voice.mjs [site folder]
//
// Reads the built HTML the way a visitor, a search engine, or a link preview does: the text, titles, meta tags,
// labels, and structured data. The reader's own words pass (a question, a quote, a button name, a statement they sign).

import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { pathToFileURL } from "node:url"


// About is the one page with the owner's name and first person
const ABOUT = "knowledge/company/about/index.html"
// Changelogs quote each repository as released, so the releases page is checked at its source, not here
const SKIP = new Set([ABOUT, "knowledge/company/releases/index.html", "knowledge/company/releases/older/index.html"])
const OWNER = /\bPradeep\b(?!-)|\bTathineni\b|linkedin\.com\/in\//i
const FIRST = /\bI\b(?![/-])|\bI['’](m|ve|ll|d)\b|\b([Mm]e|[Mm]y|[Mm]yself|[Mm]ine)\b/
const SIGNED = /^\s*I (confirm|agree|authorize|understand|consent)\b/
// Quoted words, "remember me", and paths such as /1NEON/me
const READER = /["“][^"“”]*["”]|\bremember me\b|\/me\b|soc-it-2-me/gi


// Text blocks and the attributes a reader or crawler sees, each on its own line
const visible = (html) => {
  const attrs = [...html.matchAll(/\s(?:content|alt|title|aria-label|placeholder)="([^"]*)"/g)].map((m) => m[1])
  const data = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => m[1].split("\n"))
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, "")
    .replace(/<(strong|b|em|i|code|q|cite|button|label|option|h[1-6]|summary)\b[^>]*>([^<]*)<\/\1>/g, (m, tag, words) => (/^(h|summary)/.test(tag) && !/\?\s*$/.test(words) ? `\n${words}\n` : ` "${words.replace(/"/g, "")}" `))
    .replace(/<\/?(p|li|td|th|div|dt|dd|h[1-6]|blockquote|section|title|figcaption|a|span)\b[^>]*>/g, (m) => (/<\/?(a|span)\b/.test(m) ? "" : "\n"))
    .replace(/<[^>]+>/g, " ")
  return { text: `${text}\n${attrs.join("\n")}`.replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').split("\n"), data }
}

// A post or Knowledge Center page says "I" under its author's byline (neon1-corpus, byline). Its item in the feed names the author too
const BYLINED = /<a href="\/knowledge\/company\/about\/" rel="author">/
const BYLINED_ITEM = /<item>(?:(?!<\/item>)[\s\S])*?<dc:creator>[\s\S]*?<\/item>/g

export const findings = (page, path = "") => {
  if (SKIP.has(path) || (/^(blog|knowledge)\//.test(path) && BYLINED.test(page))) return []
  // A feed item's text sits in CDATA, whose mark would hide its first paragraph
  const html = path === "blog/feed.xml" ? page.replace(BYLINED_ITEM, "").replace(/<!\[CDATA\[|\]\]>/g, "") : page
  // A blog post's quote block is a message for the reader to copy and send
  const { text, data } = visible(path.startsWith("blog/") ? html.replace(/<blockquote>[\s\S]*?<\/blockquote>/g, "") : html)
  // An FAQ's headings are the reader speaking
  const asked = path.startsWith("knowledge/faq/") ? new Set([...html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").trim())) : new Set()
  const out = []
  for (const line of [...text, ...data, ...[...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])])
    if (OWNER.test(line)) out.push(`names the owner: ${line.trim().slice(0, 140)}`)
  for (const line of text)
    if (!SIGNED.test(line) && !asked.has(line.trim()) && !/\?\s*$/.test(line) && FIRST.test(line.replace(READER, ""))) out.push(`first person: ${line.trim().slice(0, 140)}`)
  return [...new Set(out)]
}


if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const site = process.argv[2] ?? "src/app/public"
  const pages = readdirSync(site, { recursive: true }).map(String).filter((f) => /\.html$|^llms\.txt$|feed\.xml$/.test(f)).sort()
  let bad = 0
  for (const f of pages) for (const m of findings(readFileSync(join(site, f), "utf8"), relative(site, join(site, f)))) { bad++; console.error(`${f}: ${m}`) }
  // A corpus release from before the rule still has the old words, and the site can ship on it: report, don't fail
  const lint = join(process.env.CORPUS_DIR ?? "", "tools/lint.mjs")
  if (bad && process.env.CORPUS_DIR && !(existsSync(lint) && readFileSync(lint, "utf8").includes("FIRST_PERSON_PAGES"))) {
    console.log(`voice: ${bad} line(s) from a corpus release older than the rule; the next corpus release fixes them`)
    process.exit(0)
  }
  console.log(bad ? `voice: ${bad} line(s) to change to neon1` : `voice: ${pages.length} pages say neon1`)
  process.exit(bad ? 1 : 0)
}
