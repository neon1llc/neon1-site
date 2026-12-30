// scripts/blog-share.mjs - The share row under a blog post (scripts/blog.mjs).

import { esc, SITE } from "./knowledge-lib.mjs"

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
export function shareOf(p) {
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
