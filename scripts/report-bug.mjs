#!/usr/bin/env node

// scripts/report-bug.mjs - Writes the report-a-bug page (/report-bug/), or checks it matches.
// Usage: node scripts/report-bug.mjs sync|check SITE_DIR   (make report-bug, and make report-bug-check)
//
// It posts to 1NEON's bug route, which mails hello@ and keeps screenshots in a private, malware-scanned bucket.
// The form is scripts/report-form.mjs, shared with the feedback page.

import { reportPage, select, WHERE, words } from "./report-form.mjs"

const screenshots = `          <div class="rb-shots">
            <span class="rb-label" id="rb-shots-l">Screenshots <span class="opt">optional</span></span>
            <input class="rb-file" id="rb-file" name="shots" type="file" accept="image/png,image/jpeg" multiple aria-labelledby="rb-shots-l" aria-describedby="rb-shots-h" />
            <label class="btn btn-ghost rb-add" for="rb-file">Add screenshots</label>
            <p class="rb-help" id="rb-shots-h">PNG or JPEG, up to 3, 3 MB each. Hide anything private.</p>
            <ul class="rb-list" id="rb-list" aria-label="Screenshots to send"></ul>
          </div>`

reportPage({
  name: "report-bug",
  form: "Report a bug form",
  title: "Report a bug",
  lead: "Something broken? Say where and what happened.",
  subject: "Bug%20report",
  fields: [
    select("Where?", "where", WHERE),
    words("What happened?", "What did you do? What did you expect? What happened instead?"),
    screenshots,
  ],
  send: "Send report",
  again: "Report another",
  aside: `Found a security issue? <a class="ext" href="mailto:security@neon1.tech"><span class="ext-end">Email security@neon1.tech</span></a> instead.`,
  description: "Report a bug on neon1.tech, 1NEON, or Neo. Say where it happened and what you did, and add screenshots. Leave an email only if you want a reply.",
  shell: { type: "form" },
  hint: "run make report-bug to rewrite the report-a-bug page",
})
