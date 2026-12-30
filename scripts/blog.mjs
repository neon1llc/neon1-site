#!/usr/bin/env node

// scripts/blog.mjs - Writes the blog (/blog/) from neon1-corpus, or checks it matches.
// Usage: node scripts/blog.mjs sync|check SITE_DIR BLOG_EXPORT KNOWLEDGE_EXPORT   (make blog, and make blog-check)
//
// BLOG_EXPORT is the corpus's blog bundle (tools/export.mjs --target blog) from CORPUS_TAG, the newest corpus
// release unless the Makefile is told otherwise; KNOWLEDGE_EXPORT is its knowledge bundle, so a post's links to
// other corpus documents open their Knowledge Center pages. Every post becomes /blog/<slug>/index.html, newest
// first by month on /blog/index.html, with an RSS feed at /blog/feed.xml. Like the Knowledge Center, the folder is built by
// make content and never committed: sync rewrites it and the sitemap's blog block; check fails if anything differs.

import { readFileSync } from "node:fs"
import { join, posix } from "node:path"
import { load, slugOf, singleH1, keepCodes, classifyLinks, bindExtArrows, staticChecks, labelCells, indexEntry, esc, htmlText, longDate, SITE, CORPUS_BLOB } from "./knowledge-lib.mjs"
import { parseWhen } from "./saga-strip.mjs"
import { searchBox, homeFrame, page as page_, ORG, WEBSITE, LICENSE, OG_IMAGE, crumbs, band, CORPUS_LINK, rights, dateFacts, docMain, shortBox, sitemapWith, syncFolder } from "./page-shell.mjs"


const [mode, siteDir, blogExport, knowledgeExport] = process.argv.slice(2)
if (!["sync", "check"].includes(mode) || !siteDir || !blogExport || !knowledgeExport) {
  console.error("usage: node scripts/blog.mjs sync|check SITE_DIR BLOG_EXPORT KNOWLEDGE_EXPORT")
  process.exit(2)
}

const BLOG = "/blog/"
const FEED = `${BLOG}feed.xml`
const TIMELINE = `${BLOG}timeline/`
const frame = homeFrame(readFileSync(join(siteDir, "index.html"), "utf8"))


// ---- The posts ----

// The day a post stands on: the day it's about (about_on, named by about), one post to a day. It's always shown with what happened
// that day, so it never reads as the day the post was written or published: writtenLine and the facts say those. A post from a corpus
// release without it stands on its publication day
const publicDay = (d) => d.data.public_on ?? d.data.created
const dayOf = (d) => d.data.about_on ?? publicDay(d)
// When it was really written. A post about an earlier day says that it looks back
const writtenLine = ({ data: d }) => (d.about_on ? `${d.created > d.about_on ? "Looking back, written" : "Written"} ${longDate(d.created)}` : "")
const monthOf = (iso) => iso.slice(0, 7)
const monthName = (iso) => longDate(iso).replace(/ \d+,/, "")
const monthDay = (iso) => longDate(iso).replace(/, \d{4}$/, "")

// What a reader comes for (neon1-corpus schema, post.topic), in the order the index offers them. A post from a corpus release that
// named its topics another way shows none
const TOPICS = {
  office: "Small offices",
  hiring: "Hiring tech help",
  ai: "AI",
  community: "Community",
  learning: "School and learning",
  earth: "Earth and space",
  websites: "Websites",
}
const topicOf = (p) => TOPICS[p.data.topic]

// Posts by the day each is about, newest first, each with its address; ties keep the corpus's order
const manifest = JSON.parse(readFileSync(join(blogExport, "manifest.json"), "utf8"))
const posts = manifest.files
  .map((entry) => JSON.parse(readFileSync(join(blogExport, entry.json), "utf8")))
  .filter((d) => d.type === "post")
  .map((d) => ({ ...d, slug: slugOf(d.id, "blog"), url: `${BLOG}${slugOf(d.id, "blog")}/` }))
  .sort((a, b) => dayOf(b).localeCompare(dayOf(a)))

// Every page a post can link to: other posts, and the Knowledge Center's documents
const knowledge = load(knowledgeExport)
const bySource = new Map([...knowledge.docs.map((d) => [d.source, d]), ...posts.map((p) => [p.source, p])])
const byId = new Map([...knowledge.docs.map((d) => [d.id, d]), ...posts.map((p) => [p.id, p])])

// A post's relative links (../products/x.md) open that document's page here, or its source on GitHub
function relink(html, doc, { absolute = false } = {}) {
  const from = posix.dirname(doc.source)
  return html.replace(/href="([^"]+)"/g, (whole, href) => {
    if (/^[a-z]+:/i.test(href) || href.startsWith("#") || href.startsWith("/")) return whole
    const [path, hash] = href.split("#")
    const target = posix.normalize(posix.join(from, path))
    const found = bySource.get(target)
    const url = found ? (absolute ? SITE : "") + found.url : CORPUS_BLOB + target
    return `href="${url}${hash ? `#${hash}` : ""}"`
  })
}
const bodyOf = (p) => keepCodes(labelCells(bindExtArrows(staticChecks(classifyLinks(relink(singleH1(p.html, p.title), p))))))
// The Summary box's sentences, linked the same way as the text
const shortOf = (p) => (p.shortHtml ?? []).map((h) => keepCodes(bindExtArrows(classifyLinks(relink(h, p)))))
// The same sentences as plain text, for structured data (a jump to one of the post's own sections is left out)
const plainText = (html) => htmlText(html).replace(/\s+/g, " ").trim()

// Minutes to read the text, Sources left out, at 230 words a minute, never under one
const WPM = 230
const minutesOf = (p) => {
  const words = p.sections.filter((s) => s.heading !== "Sources").map((s) => plainText(s.html)).join(" ").split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / WPM))
}


// ---- Structured data ----

// ORG, WEBSITE, and crumbs come from page-shell.mjs, shared with the Knowledge Center
const BLOG_ID = { "@id": `${SITE}${BLOG}#blog` }
const posting = (p) => ({
  "@type": "BlogPosting",
  "@id": `${SITE}${p.url}#post`,
  url: `${SITE}${p.url}`,
  headline: p.title,
  description: p.summary,
  dateCreated: p.data.created,
  ...(p.data.public_on ? { datePublished: p.data.public_on } : {}),
  dateModified: p.data.updated,
  ...(p.data.about_on ? { temporalCoverage: p.data.about_on } : {}),
  author: ORG,
  ...(p.shortHtml?.length ? { abstract: p.shortHtml.map((h) => plainText(h.replace(/\s*<a href="#[^"]*">[^<]*<\/a>\.?/g, ""))).join(" ") } : {}),
  timeRequired: `PT${minutesOf(p)}M`,
})


// ---- Pages ----

const feedLink = `\n  <link rel="alternate" type="application/rss+xml" title="neon1 blog" href="${FEED}" />`
// Only a post with a cycles figure loads its script and styles
const cycles = (opts) => opts.main.includes('<div class="cy">')
const index = (opts) => opts.kind === "index"
// A blog page in the shared frame, with the feed linked
const page = (opts) => page_(frame, {
  ...opts,
  current: "blog",
  generator: "scripts/blog.mjs from neon1-corpus. Edit the corpus, then run make blog",
  styles: ["/css/knowledge.css", "/shared/doc.css", ...(index(opts) ? ["/css/blog.css"] : []), ...(cycles(opts) ? ["/css/cycles.css"] : [])],
  scripts: ["/js/fold.js", "/js/knowledge-toc.js", "/js/blog-share.js", ...(opts.path === BLOG ? ["/js/blog-topics.js"] : []), ...([BLOG, TIMELINE].includes(opts.path) ? ["/js/search.js"] : []), ...(cycles(opts) ? ["/js/cycles.js"] : [])],
  head: feedLink,
})

// When a post was written (writtenLine says it above the title), went public, and last changed. A day it shares with the next one isn't repeated, and
// Published appears only once the post really is public
const datesOf = ({ data: d }) => [
  !d.about_on && d.created !== d.public_on ? ["Written", longDate(d.created)] : null,
  ...dateFacts(d.public_on, d.updated).filter(([label]) => label !== "Updated" || d.updated !== publicDay({ data: d })),
  d.covers ? ["Work from", d.covers] : null,
].filter(Boolean)

// The facts under a post's title: who wrote it, when, how long it takes, what kind, and who it's for
const factsOf = (p) => [
  ["By", '<a href="/knowledge/company/about/">neon1</a>', true],
  ...datesOf(p),
  ["Read", `${minutesOf(p)} min`],
  topicOf(p) ? ["Topic", topicOf(p)] : null,
  p.data.audience ? ["For", p.data.audience] : null,
].filter(Boolean)

// The blog's one line about itself, for its page, its search result, and its feed
const ABOUT = "Plain answers for small offices, families, and anyone hiring or building technology."
// How the posts are ordered, said once at the top of the index and the timeline
const ORDER = "Each post stands beside the day it's about, and says when it was written."
const DRAFT = '<span class="bl-draft">Draft</span>'
// One post on the index: its day and what happened then, beside the post
const entry = (p) => `            <li class="bl-post"${topicOf(p) ? ` data-topic="${p.data.topic}"` : ""}>
              <p class="bl-when"><time datetime="${dayOf(p)}">${monthDay(dayOf(p))}</time>${p.data.about ? `<span>${keepCodes(esc(p.data.about))}</span>` : ""}</p>
              <div>
                <h3><a href="${p.url}">${esc(p.title)}</a></h3>
                <p>${keepCodes(esc(p.summary))}</p>
                <p class="bl-meta">${[topicOf(p), `${minutesOf(p)} min read`].filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join("")}${p.data.public_on ? "" : DRAFT}</p>
              </div>
            </li>`
// The search box, on the index and on the timeline; its results take the place of #bl-browse
const search = searchBox({
  label: "Search the blog", hint: 'Try "tax documents" or "MFA"', index: `${BLOG}search-index.json`, browse: "bl-browse",
  empty: "No post about that yet", terms: ["MFA", "tax season", "AI"],
  help: `<a href="/#contact">Contact</a> reaches neon1.`,
  other: { index: "/knowledge/search-index.json", name: "the knowledge center" },
})

// The topics as buttons, once there are enough posts to need them. They need the script, so blog.css leaves them out without it
const ENOUGH = 8
function topicsNav() {
  const counts = Object.entries(TOPICS).map(([key, label]) => [key, label, posts.filter((p) => p.data.topic === key).length]).filter(([, , n]) => n)
  if (posts.length < ENOUGH || counts.length < 2) return ""
  return `
      <div class="bl-topics" role="group" aria-label="Show posts about">
${[["", "Everything", posts.length], ...counts].map(([key, label, n]) => `        <button type="button" data-ctl data-topic="${key}" aria-pressed="${!key}">${label} <span>${n}</span></button>`).join("\n")}
      </div>
      <p class="kc-sr" role="status" id="bl-said"></p>`
}

// The blog's index: months, newest first, each with its posts by day
function indexPage() {
  const months = [...new Set(posts.map((p) => monthOf(dayOf(p))))]
  const list = posts.length
    ? `      <div class="bl-months">
${months.map((m) => `        <section class="bl-month" aria-labelledby="m${m}">
          <h2 id="m${m}">${monthName(`${m}-01`)}</h2>
          <ol>
${posts.filter((p) => monthOf(dayOf(p)) === m).map(entry).join("\n")}
          </ol>
        </section>`).join("\n")}
      </div>`
    : "      <p>No posts yet.</p>"
  const main = `${band({ id: "blog-title", eyebrow: "neon1 · blog", title: "Blog", lead: posts.some((p) => p.data.about_on) ? `${ABOUT} ${ORDER}` : ABOUT, after: search.box })}${search.results}

    <div class="kc-body bl">
      <div id="bl-browse">${topicsNav()}
${list}
      </div>

      <p class="bl-more"><a href="${TIMELINE}">See the posts beside the work they came from</a><br /><a href="${FEED}">Follow with RSS</a></p>
      <p class="kc-colophon">Posts come from ${CORPUS_LINK} and are shared under CC BY-ND 4.0.</p>
    </div>`
  return page({
    title: "Blog · neon1",
    description: ABOUT,
    path: BLOG,
    main,
    kind: "index",
    ld: [
      { "@type": "Blog", ...BLOG_ID, url: `${SITE}${BLOG}`, name: "neon1 blog", inLanguage: "en-US", isPartOf: WEBSITE, publisher: ORG, author: ORG, blogPost: posts.map(posting) },
      crumbs([["Blog"]]),
    ],
  })
}

// The timeline: what neon1 did, from the first release of neon1.tech on, with its posts among it, oldest first. Saga (corpus company-history)
// is the one place the work is written, so its dated rows are read from there. A post stands on the day it's about, with the
// day it was written under it, and work a post tells of (the post's `covers` is that row's When) links to it
const TIMELINE_FROM = 2025 * 12 + 8
const cellsOf = (row) => [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1])
function timelinePage() {
  const saga = byId.get("company-history")
  if (!saga) throw new Error("blog: the timeline needs company-history (Saga) in the knowledge export")
  const inner = (html) => bindExtArrows(classifyLinks(relink(html, saga)))
  const told = (when) => posts.filter((p) => p.data.covers && p.data.covers.replace(/ onward$/, "") === when)
  const work = [...saga.html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => cellsOf(m[1])).filter((c) => c.length >= 2)
    .map(([when, what, rec]) => ({ when: plainText(when), what, rec }))
    // The post itself is on the line, so the row that records it isn't needed
    .filter((e) => !/href="[^"]*\/blog\//.test(e.rec ?? ""))
    .map((e) => ({ ...e, ...parseWhen(e.when) }))
    .filter((e) => (e.to ?? e.from) > TIMELINE_FROM)
    .map((e) => ({ from: e.from, html: `<li><p class="kc-tl-when">${e.when}</p><p class="kc-tl-what">${inner(e.what)}</p>${e.rec ? `<p class="kc-tl-rec">${inner(e.rec)}</p>` : ""}${told(e.when).map((p) => `<p class="kc-tl-rec">Written about later: <a href="${p.url}">${esc(p.title)}</a></p>`).join("")}</li>` }))
  const written = posts.map((p) => ({
    from: parseWhen(longDate(dayOf(p))).from,
    html: `<li class="is-post"><p class="kc-tl-when"><time datetime="${dayOf(p)}">${longDate(dayOf(p))}</time>${p.data.about ? ` · ${keepCodes(esc(p.data.about))}` : ""}</p><p class="kc-tl-what"><a href="${p.url}">${esc(p.title)}</a></p><p class="kc-tl-rec">${["Blog post", writtenLine(p), p.data.covers ? `work from ${esc(p.data.covers)}` : "", p.data.public_on ? "" : DRAFT].filter(Boolean).join(" · ")}</p></li>`,
  }))
  const all = [...work, ...written].sort((a, b) => a.from - b.from)
  const years = [...new Set(all.map((e) => Math.floor(e.from / 12)))]
  // The months of a year that hold something, each with its heading
  const monthsOf = (y) => [...new Set(all.map((e) => Math.floor(e.from)))].filter((m) => Math.floor(m / 12) === y)
  const isoMonth = (m) => `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`
  const main = `${band({ id: "timeline-title", eyebrow: "neon1 · blog", title: "Timeline", lead: "What neon1 was working on, and what it has written, by month. Each post stands beside the day it's about, and says when it was written.", after: search.box })}${search.results}

    <div class="kc-body">
      <div class="kc-text doc" id="bl-browse">
        <div class="kc-tl-run">
${years.map((y) => `          <h2 class="kc-tl-year" id="y${y}">${y}</h2>
${monthsOf(y).map((m) => `          <h3 class="kc-tl-month" id="t${isoMonth(m)}">${monthName(`${isoMonth(m)}-01`)}</h3>
          <ol class="kc-timeline">
${all.filter((e) => Math.floor(e.from) === m).map((e) => `            ${e.html}`).join("\n")}
          </ol>`).join("\n")}`).join("\n")}
        </div>
        <p><a href="${saga.url}">Saga</a> has the full record since 2024, and <a href="${BLOG}">the blog</a> has every post.</p>
      </div>
      <p class="kc-colophon">The work and the posts come from ${CORPUS_LINK} and are shared under CC BY-ND 4.0.</p>
    </div>`
  return page({
    title: "Timeline · neon1 blog",
    description: "What neon1 has worked on since September 2025, with the posts it wrote, in order.",
    path: TIMELINE,
    main,
    kind: "index",
    ld: [
      { "@type": "CollectionPage", "@id": `${SITE}${TIMELINE}#page`, url: `${SITE}${TIMELINE}`, name: "neon1 blog timeline", inLanguage: "en-US", isPartOf: BLOG_ID, publisher: ORG },
      crumbs([["Blog", `${SITE}${BLOG}`], ["Timeline"]]),
    ],
  })
}

// Share: one short row, after the evidence that share rows are rarely used and that long ones are used least
// (GOV.UK and Moovweb measured about 2 clicks in 1,000; Big Medium found more than three buttons lowered use).
// Most people share by copying the address, or through the phone's own share sheet, so the row leads with
// that: Share (the device's sheet, where there is one) or Copy link (elsewhere), then LinkedIn, then Email.
// Readers who came from a social network are many times likelier to share back to it, so js/blog-share.js
// reveals that network's link too. Every service link is a plain link to the service's own share page:
// no outside script runs on neon1.tech (the CSP allows none) and nothing tracks the reader
const NETWORKS = [
  // [name, the referring hosts that reveal it, share address]
  ["X", "x.com t.co twitter.com", (u, t) => `https://x.com/intent/post?text=${t}&url=${u}`],
  ["Facebook", "facebook.com", (u) => `https://www.facebook.com/sharer/sharer.php?u=${u}`],
  ["Bluesky", "bsky.app", (u, t) => `https://bsky.app/intent/compose?text=${t}%20${u}`],
  ["Threads", "threads.net threads.com", (u, t) => `https://www.threads.com/intent/post?text=${t}%20${u}`],
  ["Reddit", "reddit.com", (u, t) => `https://www.reddit.com/submit?url=${u}&title=${t}`],
]
const LINKEDIN = (u) => `https://www.linkedin.com/sharing/share-offsite/?url=${u}`
// Line icons drawn like the Knowledge Center's actions (css/knowledge.css .kc-share svg)
const ICON_SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>'
const ICON_MAIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>'
// An outbound service link: the arrow after its name, as in the text (css/frame.css a.ext)
const out = (name, href) => `<a class="ext" data-ctl href="${esc(href)}" target="_blank" rel="noopener"><span class="ext-end">${name}</span><span class="kc-sr"> (opens in a new tab)</span></a>`
function shareOf(p) {
  const url = `${SITE}${p.url}`
  const [u, t] = [encodeURIComponent(url), encodeURIComponent(p.title)]
  const mail = `mailto:?subject=${t}&body=${encodeURIComponent(`${p.summary}\n\n${url}`)}`
  const from = NETWORKS.map(([name, hosts, href]) => `          <li hidden data-from="${hosts}">${out(name, href(u, t))}</li>`)
  return `
      <aside class="kc-share" aria-labelledby="kc-share-h" data-url="${esc(url)}" data-title="${esc(p.title)}" data-text="${esc(p.summary)}">
        <h2 id="kc-share-h">Share</h2>
        <ul>
          <li class="kc-share-js"><button type="button" class="kc-share-btn">${ICON_SHARE}<span>Share</span></button></li>
${from.join("\n")}
          <li>${out("LinkedIn", LINKEDIN(u))}</li>
          <li><a data-ctl href="${esc(mail)}">${ICON_MAIL}Email</a></li>
        </ul>
        <p class="kc-share-status" role="status"></p>
      </aside>`
}

// One post's page, with its share links and what to read next
function postPage(p) {
  const body = bodyOf(p)
  // Read next: the post's related documents, then the two newest other posts not already listed
  const related = (p.data.related ?? []).map((id) => byId.get(id)).filter(Boolean)
  const more = posts.filter((x) => x.id !== p.id && !related.some((r) => r.id === x.id)).slice(0, 2)
  const kicker = (d) => (d.type === "post" ? "Blog" : knowledge.manifest.shelves[d.shelf]?.label ?? "Knowledge center")
  const next = [...related, ...more].map((d) => ({ url: d.url, kicker: kicker(d), title: d.title }))
  const main = docMain({
    crumbs: [["Blog", BLOG], [topicOf(p) ?? "Post"]],
    flag: p.data.about_on ? `<p class="kc-about"><time datetime="${p.data.about_on}">${longDate(p.data.about_on)}</time> · ${keepCodes(esc(p.data.about))}<small>${writtenLine(p)}</small></p>\n        ` : "",
    title: p.title, summary: p.summary, facts: factsOf(p), short: shortOf(p), sections: p.sections, body, after: shareOf(p), next, from: "blog",
    colophon: `${rights(p.source)} <a href="${FEED}">Follow with RSS</a>.`,
  })
  const ld = [
    {
      ...posting(p),
      mainEntityOfPage: `${SITE}${p.url}`,
      inLanguage: "en-US",
      publisher: ORG,
      isPartOf: BLOG_ID,
      license: LICENSE,
      image: OG_IMAGE,
      ...(topicOf(p) ? { articleSection: topicOf(p) } : {}),
      ...(p.data.audience ? { audience: { "@type": "Audience", audienceType: p.data.audience } } : {}),
    },
    crumbs([["Blog", `${SITE}${BLOG}`], [p.title]]),
  ]
  return page({ title: `${p.title} · neon1 blog`, description: p.summary, path: p.url, main, kind: "doc", ld })
}


// ---- The feed ----

// RSS 2.0, by the day each really went public, newest first, each item with its summary and the whole post. Dates are noon New York time on the day
// published, so readers in any US time zone see the same day
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const rfc822 = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`)
  return `${DAYS[d.getUTCDay()]}, ${String(d.getUTCDate()).padStart(2, "0")} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()} 12:00:00 -0500`
}
// The whole post with absolute links, since a feed reader shows it away from neon1.tech, led by its short
// version. A link to the post's own section points at the post on neon1.tech
const feedShort = (p) => shortBox((p.shortHtml ?? []).map((h) => classifyLinks(relink(h, p, { absolute: true })).replace(/href="#/g, `href="${SITE}${p.url}#`)))
const feedBody = (p) => (feedShort(p) + classifyLinks(relink(singleH1(p.html, p.title), p, { absolute: true }))).replace(/\]\]>/g, "]]&gt;")
function feed() {
  const latest = posts.map((p) => p.data.public_on).filter(Boolean).sort().at(-1)
  const byPublic = [...posts].sort((a, b) => publicDay(b).localeCompare(publicDay(a)))
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- ${FEED} - Generated by scripts/blog.mjs from neon1-corpus. Edit the corpus, then run make blog. -->
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>neon1 blog</title>
    <link>${SITE}${BLOG}</link>
    <atom:link href="${SITE}${FEED}" rel="self" type="application/rss+xml" />
    <description>${ABOUT}</description>
    <language>en-us</language>
    <copyright>© neon1 LLC. CC BY-ND 4.0.</copyright>${latest ? `
    <lastBuildDate>${rfc822(latest)}</lastBuildDate>` : ""}
${byPublic.map((p) => `    <item>
      <title>${xml(p.title)}</title>
      <link>${SITE}${p.url}</link>
      <guid isPermaLink="true">${SITE}${p.url}</guid>${p.data.public_on ? `
      <pubDate>${rfc822(p.data.public_on)}</pubDate>` : ""}
${topicOf(p) ? `      <category>${xml(topicOf(p))}</category>
` : ""}      <description>${xml(p.summary)}</description>
      <content:encoded><![CDATA[${feedBody(p)}]]></content:encoded>
    </item>`).join("\n")}
  </channel>
</rss>
`
}


// ---- Writing or checking ----

const want = new Map([["blog/index.html", indexPage()], ["blog/feed.xml", feed()], ["blog/timeline/index.html", timelinePage()]])
for (const p of posts) want.set(`${p.url.slice(1)}index.html`, postPage(p))
// The search index holds the same posts as the page and nothing else: a release's bundle has no drafts (neon1-corpus tools/export.mjs), and
// dev's drafts say so in the results
want.set("blog/search-index.json", JSON.stringify({ v: 2, docs: posts.map((p) => ({
  ...indexEntry({ url: p.url, title: p.title, summary: p.summary, shelf: topicOf(p) ?? "Blog", type: "Post", draft: !p.data.public_on, sections: p.sections }),
  on: p.data.about_on ? writtenLine(p).replace(/^Looking back, w/, "W") : longDate(dayOf(p)),
})) }) + "\n")

// The sitemap lists the blog between its <!-- blog --> markers, each post with its updated date
const sitemapFile = join(siteDir, "sitemap.xml")
const sitemapNow = readFileSync(sitemapFile, "utf8")
const lastmod = posts.map((p) => p.data.updated).sort().at(-1)
const sitemapWant = sitemapWith(sitemapNow, "blog", [[`${SITE}${BLOG}`, lastmod], [`${SITE}${TIMELINE}`, lastmod], ...posts.map((p) => [`${SITE}${p.url}`, p.data.updated])])

syncFolder({
  name: "blog", mode, siteDir, folder: "blog", want,
  extras: [{ file: sitemapFile, now: sitemapNow, want: sitemapWant, label: "sitemap.xml blog block" }],
  limit: (path) => (/\.(xml|json)$/.test(path) ? Infinity : 120 * 1024),
  hint: "run make blog to rewrite the blog from the corpus",
})
