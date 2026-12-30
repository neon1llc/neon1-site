// scripts/report-form.mjs - Builds the report-a-bug and feedback pages, or checks they match: one form, whose fields
// each page gives (scripts/report-bug.mjs, scripts/feedback.mjs). Its script is js/report-form.js and its look css/report-bug.css.
//
// Neither page is part of the corpus. The bar, menu, and footer come from index.html through the page shell, so the
// pages follow the home page. Like the Knowledge Center and the blog, their folders are built by make content and never
// committed. They are left out of the sitemap and ask search engines to skip them.

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { homeFrame, page as page_, band, syncFolder } from "./page-shell.mjs"

// Where or what it is about: the value the API takes (1NEON's routes/bug.ts WHERE), and the words shown. Other pages
// link here with one of the values, such as /report-bug/?from=neo, and js/where-from.js sets the dropdown from it
export const WHERE = [
  ["site", "Main site"],
  ["1neon", "1NEON"],
  ["demo", "1NEON demo"],
  ["walkthrough", "1NEON live walkthrough"],
  ["neo", "Neo chat"],
  ["kc", "Knowledge Center"],
  ["blog", "Blog"],
  ["other", "Other"],
]

/** A required dropdown, with nothing picked at first */
export const select = (label, name, options) => `          <label><span>${label}<span class="req" aria-hidden="true">*</span></span><select name="${name}" required>
            <option value="">Pick one</option>
${options.map(([v, t]) => `            <option value="${v}">${t}</option>`).join("\n")}
          </select></label>`

/** The required message box */
export const words = (label, placeholder) => `          <label><span>${label}<span class="req" aria-hidden="true">*</span></span><textarea name="what" rows="6" maxlength="3000" required placeholder="${placeholder}"></textarea></label>`

/** Writes or checks one page. `name` is its folder and its script, `form` is the form's label, `subject` the email's when
 * there is no script, `send` and `again` the buttons, `aside` the line under the form, and `shell` goes to the page shell */
export function reportPage({ name, form, title, lead, subject, fields, send, again, aside, description, shell = {}, hint }) {
  const [mode, siteDir] = process.argv.slice(2)
  if (!["sync", "check"].includes(mode) || !siteDir) {
    console.error(`usage: node scripts/${name}.mjs sync|check SITE_DIR`)
    process.exit(2)
  }
  const frame = homeFrame(readFileSync(join(siteDir, "index.html"), "utf8"))

  const main = `${band({ id: "rb-h", eyebrow: "neon1", title, lead })}
    <section class="rb" aria-label="${form}">
      <div class="rb-inner">
        <!-- The form shows at once; only without JavaScript (it can't send) is it swapped for the email link -->
        <noscript><link rel="stylesheet" href="/css/rb-nojs.css"><p class="rb-nojs">This form needs JavaScript. Email <a class="ext" href="mailto:hello@neon1.tech?subject=${subject}"><span class="ext-end">hello@neon1.tech</span></a> instead.</p></noscript>
        <form class="rb-form" id="rb-form" method="post" novalidate>
${fields.join("\n")}
          <label><span>Email <span class="opt">optional</span></span><input name="email" type="email" autocomplete="email" maxlength="200" /><span class="rb-help">Only if you want a reply.</span></label>
          <!-- Hidden from people and screen readers; a bot that fills every field fills this one -->
          <div class="rb-hp" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore /></label></div>
          <p class="rb-help" id="rb-sent">Sent with it: the page you came from, your theme, browser, and window size.</p>
          <script src="/js/sent-line.js"></script>
          <div class="rb-actions"><button class="btn btn-primary" type="submit">${send}</button><p class="rb-status" id="rb-status" role="status"></p></div>
        </form>
        <div class="rb-done" id="rb-done" hidden tabindex="-1">
          <p><strong>Thanks.</strong> Your reference is <span class="rb-ref" id="rb-ref"></span>.</p>
          <p class="rb-help" id="rb-done-note">Quote it if you write to <a class="ext" href="mailto:hello@neon1.tech"><span class="ext-end">hello@neon1.tech</span></a>.</p>
          <button class="btn btn-ghost" type="button" id="rb-again">${again}</button>
        </div>
        <p class="rb-help rb-security">${aside}</p>
      </div>
    </section>`

  const html = page_(frame, {
    ...shell,
    title: `${title} · neon1`,
    description,
    path: `/${name}/`,
    main,
    kind: "page",
    current: "",
    generator: `scripts/${name}.mjs. Edit it, then run make ${name}`,
    head: `\n  <meta name="robots" content="noindex" />`,
    styles: ["/css/knowledge.css", "/css/report-bug.css", "/css/check.css"],
    scripts: [`/js/${name}.js`],
  })

  syncFolder({
    name, mode, siteDir, folder: name,
    want: new Map([[`${name}/index.html`, html]]),
    hint,
  })
}
