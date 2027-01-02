// docs/usability/seed/1neon-usability.ts (neon1-site) - Start states for the 1NEON usability tasks U1 to U6
// (docs/usability/scenarios-1neon.md): one made-up client, Lantern Lane Bakery, with a proposal waiting on a
// decision, a file request, an unpaid deposit invoice, and a handover waiting for acceptance.
//
// It runs inside a 1NEON checkout, beside MATRIS's script, and follows it (apps/api/src/scripts/matris.ts):
//   cp docs/usability/seed/1neon-usability.ts ../neon1-1NEON/apps/api/src/scripts/usability.ts
//   cd ../neon1-1NEON/apps/api && AWS_PROFILE=neon1 npx tsx src/scripts/usability.ts          (says what it would do)
//   cd ../neon1-1NEON/apps/api && AWS_PROFILE=neon1 npx tsx src/scripts/usability.ts --yes    (resets the bakery)
// Dev only. It deletes and rebuilds the bakery's own rows and files and touches nothing else, so run it before
// every session: the tasks change what they start from. The organization is a test one (left out of notices,
// counts, and All clients) and every person is a plus-address of neon1's test inbox, so a code or a reminder
// lands with neon1. Writing sends no mail.


import { fileURLToPath } from "node:url";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchWriteCommand, DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import {
  AGREEMENT_EDITION, AGREEMENT_TEXT, SIGN_AUTHORITY, DEFAULT_STAGES, InvoiceFields, Item,
  alignPrice, assessed, canonical, newId, depositLines, formatClientId, invoiceNumber, invoiceTotal, rankBetween, sha256Hex, signature,
  type Member, type Project, type Tenant, type User,
} from "@1neon/domain";
import { issueProposal } from "../proposals.ts";
import { CognitoDirectory } from "../services.ts";
import { DynamoTable } from "../store/dynamo.ts";
import { Repo } from "../store/repo.ts";


/** Bumped with every change to a start state; the facilitator's notes record it */
export const USABILITY_VERSION = "1.0.0";
const SLUG = "usability-lantern";

// The only targets this script writes to (the same dev stack as MATRIS)
const TO = { table: "1neon-dev", docs: "neon1-1neon-docs-dev", pool: "us-east-1_esCtB0X3J" };
const OPERATORS = ["pradeep@neon1.tech", "neon1llc.test@gmail.com"];
if (!TO.table.endsWith("-dev") || !TO.docs.endsWith("-dev")) throw new Error("usability: target must be dev");

// The people: Dana is the participant's role; Sam is there so the organization looks like a real one
const PEOPLE = [
  { key: "dana", name: "Dana Ruiz", title: "Owner", access: "admin", tag: "usability.druiz" },
  { key: "sam", name: "Sam Okafor", title: "Shift manager", access: "editor", tag: "usability.sokafor" },
] as const;
const plus = (base: string, tag: string) => { const [local, host] = base.split("@"); return `${local}+${tag}@${host}`; };

// A made-up hourly rate for estimates (never neon1's rate)
const RATE = 12_000;

// Time `n` days from now (negative is the past), so the start states always read as current
const DAY = 86_400_000;
const day = (n: number, hour = 15) => { const d = new Date(Date.now() + n * DAY); d.setUTCHours(hour, 0, 0, 0); return d.toISOString(); };
const date = (n: number) => day(n).slice(0, 10);


/** Builds the bakery in an empty slot of the store (pure data through the Repo; sends nothing). The gmail operator is the inbox the plus-addresses hang off */
export async function seedUsability(repo: Repo, o: { operators: string[]; tenantId?: string; clientId?: string }) {
  // --- People ----------------------------------------------------------------------------------------------------------
  const base = o.operators.find((e) => e.endsWith("@gmail.com")) ?? o.operators[0]!;
  const t0 = day(-60);
  // Operators keep their own profile; the bakery's people are rewritten to the story's on each run
  const ensure = async (email: string, name: string, title: string, own = true): Promise<User> => {
    const uid = await repo.userIdForEmail(email);
    const prior = uid ? await repo.getUser(uid) : undefined;
    if (prior && !own) return prior;
    // tour "done": the welcome tour would otherwise open over the first task
    const u: User = { id: prior?.id ?? newId("u"), email, name, title, phone: "", operator: false, strongAuth: false, theme: "providence", menu: "default", tour: "done", timeZone: "America/New_York",
      version: (prior?.version ?? 0) + 1, createdAt: prior?.createdAt ?? t0, updatedAt: day(-1), updatedBy: prior?.id ?? "usability" };
    if (prior) await repo.saveUser(u, prior.version); else await repo.createUser(u);
    return u;
  };
  const neon1 = await ensure(base, "neon1", "", false);
  const pradeep = await ensure(o.operators.find((e) => e.endsWith("@neon1.tech")) ?? base, "Pradeep", "", false);
  const dana = await ensure(plus(base, PEOPLE[0].tag), PEOPLE[0].name, PEOPLE[0].title);
  const sam = await ensure(plus(base, PEOPLE[1].tag), PEOPLE[1].name, PEOPLE[1].title);

  // --- The organization ------------------------------------------------------------------------------------------------
  const tid = o.tenantId ?? newId("t");
  const party = { legalName: "Lantern Lane Bakery LLC", address: "12 Lantern Lane, Riverton, NY" };
  const t: Tenant = {
    id: tid, slug: SLUG, clientId: o.clientId ?? formatClientId(await repo.nextClientNumber()), name: "[test] Lantern Lane Bakery", status: "active",
    stages: DEFAULT_STAGES.map((s) => ({ ...s })), timeZone: "America/New_York", place: "Riverton, NY", link: "https://lanternlane.example/",
    // Signed at the current edition, so no task starts with the agreement in the way
    agreements: [{ ...signature("agreement", AGREEMENT_EDITION, await sha256Hex(AGREEMENT_TEXT), { typedName: dana.name, consent: true }, { id: dana.id, name: dana.name, email: dana.email }, day(-58)), party, authority: SIGN_AUTHORITY }],
    choices: [{ caseStudies: "later", naming: "ask", by: dana.id, name: dana.name, email: dana.email, at: day(-58), edition: AGREEMENT_EDITION }],
    // A test organization, kept off the inactivity clock
    test: true, tags: ["test", "usability"], keptAt: day(-58),
    version: 1, createdAt: t0, updatedAt: day(-1), updatedBy: neon1.id,
  };
  await repo.createTenant(t);

  const member = async (u: User, access: Member["access"], title: string) => {
    const m: Member = { tenantId: tid, userId: u.id, email: u.email, name: u.name, title, access, status: "joined", invitedBy: neon1.id, invitedAt: day(-59), joinedAt: day(-58), lastSeenAt: day(-1),
      version: 1, createdAt: day(-59), updatedAt: day(-1), updatedBy: neon1.id };
    await repo.saveMember(m, { create: true });
  };
  await member(neon1, "admin", "");
  if (pradeep.id !== neon1.id) await member(pradeep, "admin", "");
  await member(dana, PEOPLE[0].access, PEOPLE[0].title);
  await member(sam, PEOPLE[1].access, PEOPLE[1].title);

  // --- Helpers, as in fixtures/matris.ts ------------------------------------------------------------------------------
  const audit = (at: string, actorId: string, action: string, target: string, summary: string) =>
    repo.table.write([repo.auditOp({ tenantId: tid, actorId, action, target, summary }, at)]);
  let prank = "";
  type P = Partial<Project> & Pick<Project, "key" | "name" | "stageId" | "health"> & { made: number; moved?: number };
  const project = async (x: P) => {
    prank = rankBetween(prank, "");
    const { made, moved, ...rest } = x;
    const p: Project = {
      tenantId: tid, id: newId("p"), summary: "", outcome: "", template: "blank", stageEnteredAt: day(moved ?? made), rank: prank, people: [], flags: [], archived: false,
      ...assessed(x.health, neon1.id, day((moved ?? made) + 1)), ...rest, version: 1, createdAt: day(made), updatedAt: day(moved ?? made), updatedBy: neon1.id,
    };
    await repo.saveProject(p, { create: true });
    await audit(day(made), neon1.id, "project.created", p.id, `Created ${p.key} ${p.name}`);
    return p;
  };
  const irank: Record<string, string> = {};
  const item = async (p: Project, kind: Item["kind"], title: string, extra: Partial<Item> & { ago?: number } = {}) => {
    irank[p.id] = rankBetween(irank[p.id] ?? "", "");
    const { ago, ...rest } = extra;
    const at = ago === undefined ? p.createdAt : day(ago);
    const i = Item.parse({ tenantId: tid, projectId: p.id, id: newId("i"), kind, title, body: "", status: "open", rank: irank[p.id], fields: {}, version: 1, createdAt: at, updatedAt: at, updatedBy: neon1.id, ...rest });
    if (i.status === "done" && !i.completedAt) i.completedAt = i.updatedAt;
    await repo.saveItem(i, { create: true });
    return i;
  };
  // An option Dana approved, with the decision that carries its terms and her signature
  const approve = async (p: Project, title: string, body: string, fields: Record<string, unknown>, ago: number) => {
    const opt = await item(p, "option", title, { status: "approved", body, fields, ago: ago - 3, updatedAt: day(ago) });
    const terms = { title: opt.title, body: opt.body, ...opt.fields };
    const sig = signature("approval", `${p.key}-A`, await sha256Hex(canonical(terms)), { typedName: dana.name, consent: true }, { id: dana.id, name: dana.name, email: dana.email }, day(ago));
    const d = await item(p, "decision", `Approved: ${opt.title}`, { status: "approved", ago, fields: { optionId: opt.id, optionVersion: opt.version, approvedBy: dana.id, approvedAt: day(ago), conditions: "", terms, approverName: dana.name, approverEmail: dana.email, signature: sig } });
    await audit(day(ago), dana.id, "option.approved", opt.id, `${p.key}: ${dana.name} approved "${opt.title}"`);
    return d;
  };
  const invoice = async (p: Project, seq: number, type: InvoiceFields["type"], lines: InvoiceFields["lines"], ago: number, dueIn: number, status = "issued") => {
    const f = InvoiceFields.parse({ type, lines, number: invoiceNumber(p.key, seq), issuedAt: day(ago), issuedBy: neon1.id, dueDate: date(dueIn), billTo: { org: t.name, name: dana.name, email: dana.email } });
    f.hash = await sha256Hex(canonical({ ...f, hash: undefined, total: invoiceTotal(f) }));
    const i = await item(p, "invoice", `Invoice ${f.number}`, { status, fields: f, ago });
    await audit(day(ago), neon1.id, "invoice.issued", i.id, `${p.key}: issued ${f.number}`);
    return i;
  };
  const pay = async (p: Project, inv: Item, ago: number) => {
    await item(p, "payment", `Payment on ${String(inv.fields.number)}`, { status: "done", ago, fields: { invoiceId: inv.id, amountCents: invoiceTotal(InvoiceFields.parse(inv.fields)), method: "card", ref: "Test card", receivedAt: date(ago), recordedBy: neon1.id } });
  };
  const lead = { userId: neon1.id, role: "lead_engineer" as const };
  const dm = { userId: dana.id, role: "decision_maker" as const };

  // =====================================================================================================================
  // U1, U3, U4: a proposal waiting on Dana's decision, and a file neon1 asked her for
  // =====================================================================================================================
  const order = await project({ key: "ORDER-1", name: "Online orders straight to the kitchen", stageId: "decide", health: "on_track", made: -14, moved: -3,
    summary: "Online orders print at the front counter, and someone walks each ticket back to the kitchen.", outcome: "Online orders reach the kitchen within a minute, with nobody walking them back.",
    people: [lead, dm, { userId: sam.id, role: "tech_contact" }] });
  await item(order, "discovery", "One real example of how it works today", { status: "done", ago: -13, body: "On a Saturday in November, six online orders sat at the counter for 20 minutes during the morning rush." });
  await item(order, "requirement", "Orders reach the kitchen without anyone carrying them", { ago: -12, fields: { priority: "must" } });
  await item(order, "constraint", "No new monthly fees above $25", { ago: -12 });
  await item(order, "option", "A. A second printer in the kitchen", { status: "proposed", ago: -4,
    fields: { pricing: "fixed", cost: "$650 fixed", hours: "about 5 hours", timeline: "1 week", depositPercent: 50, why: "Cheapest and quickest. Paper tickets still get lost in a rush.", costScore: 5, qualityScore: 3, effortScore: 5 } });
  await item(order, "option", "B. A kitchen screen fed by the ordering site", { status: "proposed", ago: -4,
    fields: alignPrice({ pricing: "estimate" as const, rateCents: RATE, hoursLow: 10, hoursHigh: 14, timeline: "3 weeks", depositPercent: 50, recommended: true,
      why: "Orders show the moment they're placed, and the kitchen marks them ready.", outsideCosts: "About $18 a month for the display app, billed to you", costScore: 3, qualityScore: 5, effortScore: 3,
      result: "Online orders reach the kitchen within a minute." }) });
  await issueProposal(repo, t, order, { id: neon1.id, name: "neon1" }, "", new Date(day(-3)));
  await item(order, "file_request", "Last month's sales export from the register", { ago: -3, assigneeId: dana.id, dueDate: date(2), body: "A CSV or a spreadsheet is fine. It shows how many orders come in online each hour." });

  // =====================================================================================================================
  // U5: an approved project with its deposit invoice issued and unpaid
  // =====================================================================================================================
  const books = await project({ key: "BOOKS-1", name: "Bookkeeping in one place", stageId: "build", health: "on_track", made: -30, moved: -2,
    summary: "Sales, supplier bills, and payroll live in three places, and month end takes Dana two evenings.", outcome: "Month end takes under an hour, from one set of books.",
    people: [lead, dm] });
  const bd = await approve(books, "Move the books to one accounting app", "Set up one accounting app, connect the bank and the register, and move this year's records.",
    { pricing: "fixed", cost: "$1,400 fixed", hours: "about 12 hours", timeline: "4 weeks", depositPercent: 50, recommended: true }, -3);
  await invoice(books, 1, "deposit", depositLines(bd), -2, 5);
  await item(books, "task", "Connect the bank feed", { status: "doing", ago: -2 });
  await item(books, "task", "Move this year's supplier bills", { status: "open", ago: -2 });

  // =====================================================================================================================
  // U6: finished work handed over, waiting for Dana's acceptance
  // =====================================================================================================================
  const menu = await project({ key: "MENU-1", name: "Menu and hours on the website", stageId: "handover", health: "on_track", made: -45, moved: -2,
    summary: "Menu and holiday hours on the website were weeks out of date, and customers called to check.", outcome: "Sam updates the menu and hours in five minutes, and the site shows them at once.",
    people: [lead, dm, { userId: sam.id, role: "tech_contact" }],
    handover: { at: day(-2), by: neon1.id, name: "neon1", note: "Delivered. Sam has made two updates on his own." } });
  const md = await approve(menu, "Menu and hours from one shared sheet", "The website reads the menu and hours from one sheet Sam edits.",
    { pricing: "fixed", cost: "$900 fixed", hours: "about 8 hours", timeline: "2 weeks", depositPercent: 50 }, -40);
  const mDep = await invoice(menu, 1, "deposit", depositLines(md), -39, -24);
  await pay(menu, mDep, -36);
  for (const s of ["Menu page reads from the shared sheet", "Holiday hours banner Sam can switch on", "Two-minute how-to video for Sam"]) await item(menu, "handoff", s, { status: "done", ago: -3 });
  await item(menu, "runbook", "Change the menu or the hours", { status: "done", ago: -3, body: "Edit the sheet, wait a minute, refresh the menu page." });

    return { tenant: t, projects: { order, books, menu }, people: { dana, sam } };
}

/** The dev wrapper: reset the bakery on dev, rebuild it with its IDs kept, and make sure each person can sign in */
async function main() {
  if (!process.argv.includes("--yes")) {
    console.log(`Usability ${USABILITY_VERSION}: this deletes and rebuilds the Lantern Lane Bakery test organization in ${TO.table} and s3://${TO.docs}. Nothing else is touched. Add --yes.`);
    return;
  }

  const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-1" }));
  const s3 = new S3Client({ region: "us-east-1" });
  const repo = new Repo(new DynamoTable(TO.table));

  // --- Reset: the bakery's own rows and files, found the way MATRIS's reset finds its own ------------------------
  const was = (await repo.listTenants()).find((t) => t.slug === SLUG);
  if (was) {
    const tid = was.id;
    const mine = (pk: string, sk: string) => pk === `T#${tid}` || pk.startsWith(`T#${tid}#`) || pk === `CHAT#${tid}` || pk === `SLUG#${SLUG}` ||
      (["RECOMMISSION", "WATCH"].includes(pk) && sk.startsWith(`${tid}#`)) || (pk === "COUNTER" && sk.startsWith(`ABUSE#${tid}#`));
    const doomed: { PK: string; SK: string }[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r = await db.send(new ScanCommand({ TableName: TO.table, ProjectionExpression: "PK, SK", ExclusiveStartKey: start }));
      for (const i of r.Items ?? []) if (mine(String(i.PK), String(i.SK))) doomed.push({ PK: String(i.PK), SK: String(i.SK) });
      start = r.LastEvaluatedKey;
    } while (start);
    for (let n = 0; n < doomed.length; n += 25) {
      await db.send(new BatchWriteCommand({ RequestItems: { [TO.table]: doomed.slice(n, n + 25).map((Key) => ({ DeleteRequest: { Key } })) } }));
    }
    // Files a participant uploaded in the last session (U4)
    const objs = await s3.send(new ListObjectsV2Command({ Bucket: TO.docs, Prefix: `t/${tid}/` }));
    if (objs.Contents?.length) await s3.send(new DeleteObjectsCommand({ Bucket: TO.docs, Delete: { Objects: objs.Contents.map((o) => ({ Key: o.Key! })) } }));
    console.log(`reset: ${doomed.length} rows, ${objs.Contents?.length ?? 0} files`);
  }

  const { tenant: t } = await seedUsability(repo, { operators: OPERATORS, tenantId: was?.id, clientId: was?.clientId });
  const base = OPERATORS.find((e) => e.endsWith("@gmail.com"))!;

  // --- Sign-in accounts (Cognito sends nothing) ------------------------------------------------------------------------
  const dir = new CognitoDirectory(TO.pool);
  for (const p of PEOPLE) await dir.ensureUser(plus(base, p.tag));

  console.log(`Usability ${USABILITY_VERSION} on dev: ${t.name} ${t.clientId} (${t.id}), projects ORDER-1, BOOKS-1, MENU-1`);
  for (const p of PEOPLE) console.log(`  ${p.name.padEnd(12)} ${p.access.padEnd(6)} ${plus(base, p.tag)}`);
}

// Run only when called as a script, so a test can import seedUsability
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
