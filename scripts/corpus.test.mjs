// scripts/corpus.test.mjs - Checks canonical commercial copy propagation and stale-bundle refusal.

import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { spawnSync } from "node:child_process"


// Use independent source wording so the test verifies propagation rather than a particular sales sentence
test("commercial content follows its source and refuses stale sources or hand edits", () => {
  const dir = mkdtempSync(join(tmpdir(), "neon1-corpus-"))
  try {
    const page = join(dir, "index.html")
    const source = readFileSync(resolve("src/app/public/index.html"), "utf8")
    writeFileSync(page, source)
    const names = ["Workflow automation", "Cloud and AI engineering", "Networks and connected systems", "Security readiness"]
    const documents = [
      { id: "company-mission", title: "Engineering & integration", summary: 'A source with "quoted" requirements.', sections: [] },
      { id: "services", sections: names.map((heading, i) => ({ heading, html: `<p>Source requirement ${i}.</p>` })) },
      { id: "company-process", html: `<ol>${[1, 2, 3, 4, 5].map((i) => `<li><strong>Step ${i}.</strong>Condition ${i}.</li>`).join("")}</ol>` },
      { id: "company-about", html: "<p>The source identifies the engineer.</p><p>The source defines capacity.</p>" },
      { id: "faq-working-with-neon1", data: {}, sections: [] },
    ]
    const manifest = { digest: "sha256:test-source", files: documents.map((d) => ({ id: d.id, json: `${d.id}.json` })) }
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest))
    for (const doc of documents) writeFileSync(join(dir, `${doc.id}.json`), JSON.stringify(doc))
    const run = (mode) => spawnSync(process.execPath, ["scripts/corpus.mjs", mode, dir, dir], { encoding: "utf8" })

    const synced = run("sync")
    assert.equal(synced.status, 0, synced.stderr)
    const generated = readFileSync(page, "utf8")
    assert.match(generated, /Engineering &amp; integration/)
    assert.match(generated, /A source with &quot;quoted&quot; requirements/)
    assert.match(generated, /Source requirement 3/)
    assert.match(generated, /The source defines capacity/)
    const checked = run("check")
    assert.equal(checked.status, 0, checked.stderr)

    // Direct edits must not silently supersede canonical source
    writeFileSync(page, generated.replace("Source requirement 3", "Unapproved claim"))
    assert.equal(run("check").status, 1)

    // A pre-reconciliation bundle must not silently restore the obsolete service model
    writeFileSync(page, generated)
    writeFileSync(join(dir, "services.json"), JSON.stringify({ id: "services", sections: [] }))
    const stale = run("sync")
    assert.notEqual(stale.status, 0)
    assert.match(stale.stderr, /requires the reconciled corpus/)
    assert.equal(readFileSync(page, "utf8"), generated)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
