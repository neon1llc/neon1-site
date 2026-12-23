// scripts/pdf-ua.test.mjs - The PDF/UA-1 finish on a small tagged PDF shaped like Chromium's (make logic).
// The full check is veraPDF's PDF/UA-1 profile over real prints; docs/design/documents.md says how to run it.

import { test } from "node:test"
import assert from "node:assert/strict"
import { finishPdfUA, markArtifacts, pdfString, textOf } from "./pdf-ua.mjs"

// A PDF from its objects, with a correct classic xref table, as Skia writes one
function build(objects) {
  let out = "%PDF-1.4\n"
  const offs = []
  objects.forEach((body, i) => { offs[i + 1] = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n` })
  const x = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offs.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")
  out += `trailer\n<</Size ${objects.length + 1} /Root 1 0 R /Info 2 0 R>>\nstartxref\n${x}\n%%EOF\n`
  return Buffer.from(out, "latin1")
}

const content = [
  "q 1 1 1 rg 0 0 612 792 re f Q", // the page's background: drawn, but nobody's content
  "/P <</MCID 0>> BDC BT /F1 12 Tf 72 720 Td (Hello) Tj ET EMC",
  "q 0 0 1 RG 72 700 m 200 700 l S Q", // a rule
  "/Link <</MCID 1>> BDC BT 72 690 Td (Read more) Tj ET EMC",
  "BT 72 40 Td (Page 1 of 1) Tj ET", // the running footer
].join("\n")

const sample = () => build([
  "<</Type /Catalog /Pages 3 0 R /StructTreeRoot 6 0 R /Lang (en)>>",
  "<</Title (Sample \\267 neon1) /Producer (Skia/PDF m158) /Creator (Chromium) /CreationDate (D:20261223010000+00'00')>>",
  "<</Type /Pages /Kids [4 0 R] /Count 1>>",
  "<</Type /Page /Parent 3 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /StructParents 0 /Annots [16 0 R] /Tabs /S>>",
  `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
  "<</Type /StructTreeRoot /K [7 0 R] /ParentTree 15 0 R /ParentTreeNextKey 2>>",
  "<</Type /StructElem /S /Document /P 6 0 R /K [8 0 R 9 0 R 11 0 R]>>",
  "<</Type /StructElem /S /Strong /P 7 0 R /Pg 4 0 R /K 0>>",
  "<</Type /StructElem /S /L /P 7 0 R /K [10 0 R]>>",
  "<</Type /StructElem /S /LI /P 9 0 R /Pg 4 0 R /K [17 0 R]>>",
  "<</Type /StructElem /S /Table /P 7 0 R /K [12 0 R 14 0 R]>>",
  "<</Type /StructElem /S /TR /P 11 0 R /K [13 0 R 18 0 R]>>",
  "<</Type /StructElem /S /TH /P 12 0 R /ID (h1) /A [<</O /Table /Scope /Column>>]>>",
  "<</Type /StructElem /S /TR /P 11 0 R /K [19 0 R]>>",
  "<</Nums [0 [8 0 R 17 0 R] 1 17 0 R]>>",
  "<</Type /Annot /Subtype /Link /Rect [72 688 140 700] /StructParent 1 /A <</S /URI /URI (https://neon1.tech/knowledge/)>>>>",
  "<</Type /StructElem /S /Link /P 10 0 R /Pg 4 0 R /K [1 <</Type /OBJR /Obj 16 0 R>>]>>",
  "<</Type /StructElem /S /TH /P 12 0 R /ID (h2) /A [<</O /Table /Scope /Column>>]>>",
  "<</Type /StructElem /S /TD /P 14 0 R /A [<</O /Table /Headers [(h2)]>>]>>",
])

test("finishes a Chromium-shaped PDF to PDF/UA-1's requirements", () => {
  const { pdf, report } = finishPdfUA(sample(), { title: "Sample · neon1", links: [{ href: "https://neon1.tech/knowledge/", text: "Read more" }] })
  const s = pdf.toString("latin1")
  assert.match(s, /^%PDF-1\.7/)
  assert.match(s, /<pdfuaid:part>1<\/pdfuaid:part>/)
  assert.match(s, /<rdf:li xml:lang="x-default">Sample · neon1<\/rdf:li>|Sample \xc2\xb7 neon1/)
  assert.match(s, /\/Metadata \d+ 0 R/)
  assert.match(s, /\/RoleMap <<\/Strong \/Span>>/)
  assert.match(s, /\/S \/LBody/)
  assert.match(s, /\/Contents \(Read more\)/)
  assert.deepEqual(report, { roles: 1, lbody: 1, cells: 1, links: 1, artifacts: 3 })
  // The new LBody holds the Link, and the parent tree's slots that named the LI now name it
  const lbody = Number(/(\d+) 0 obj\n<<\/Type \/StructElem\n\/S \/LBody/.exec(s)[1])
  assert.match(s, new RegExp(`/K \\[${lbody} 0 R\\]`))
  // The missing cell went in front of the one present, in the first column
  assert.match(s, /\/S \/TR\n\/P 11 0 R\n\/K \[\d+ 0 R 19 0 R\]/)
})

test("a second finish finds nothing left to do", () => {
  const once = finishPdfUA(sample(), { title: "Sample · neon1" }).pdf
  const { report } = finishPdfUA(once, { title: "Sample · neon1" })
  assert.deepEqual(report, { roles: 0, lbody: 0, cells: 0, links: 0, artifacts: 0 })
})

test("an artifact never straddles q/Q, BT/ET, or marked content", () => {
  const run = (c) => markArtifacts(Buffer.from(c, "latin1")).bytes.toString("latin1")
  assert.equal(run("q 0 0 m 1 1 l S Q"), "q /Artifact BMC\n0 0 m 1 1 l S \nEMC\nQ")
  assert.equal(run("BT (a) Tj ET"), "BT /Artifact BMC\n(a) Tj \nEMC\nET")
  assert.equal(run("0 0 1 1 re f /P <</MCID 0>> BDC (a) Tj EMC"), "/Artifact BMC\n0 0 1 1 re f \nEMC\n/P <</MCID 0>> BDC (a) Tj EMC")
  // Painting inside marked content, and state alone, stay as they are
  assert.equal(run("/P <</MCID 0>> BDC 0 0 1 1 re f EMC 1 0 0 rg"), "/P <</MCID 0>> BDC 0 0 1 1 re f EMC 1 0 0 rg")
  // A form XObject with marked content of its own stays out of the run
  assert.equal(markArtifacts(Buffer.from("/X1 Do"), (n) => n === "/X1").bytes.toString(), "/X1 Do")
  assert.equal(run("/X2 Do"), "/Artifact BMC\n/X2 Do\nEMC\n")
  // A string with a parenthesis and an operator's name in it is one operand
  assert.equal(run("BT (a\\) re f) Tj ET"), "BT /Artifact BMC\n(a\\) re f) Tj \nEMC\nET")
})

test("text strings round-trip, ASCII as a literal and the rest as UTF-16", () => {
  for (const t of ["Read more", "a (b) \\ c", "Sample · neon1", "dash – and emoji 🙂"]) assert.equal(textOf(pdfString(t)), t)
  assert.equal(pdfString("plain").raw, "(plain)")
  assert.equal(textOf({ t: "str", raw: "(\\267)" }), "·")
})
