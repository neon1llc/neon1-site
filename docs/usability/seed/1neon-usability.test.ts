// docs/usability/seed/1neon-usability.test.ts (neon1-site) - Checks the bakery's start states against the real 1NEON API
// on memory storage, so a round can be checked with no AWS access. Runs inside a 1NEON checkout, beside the seed:
//   cp docs/usability/seed/1neon-usability.ts      ../neon1-1NEON/apps/api/src/scripts/usability.ts
//   cp docs/usability/seed/1neon-usability.test.ts ../neon1-1NEON/apps/api/src/usability.test.ts
//   cd ../neon1-1NEON/apps/api && npx vitest run src/usability.test.ts


import { beforeAll, describe, expect, it } from "vitest";
import type { Item } from "@1neon/domain";
import { createApp } from "./app.ts";
import { seedUsability } from "./scripts/usability.ts";
import { MemoryDirectory, MemoryMailer, MemoryStorage, MemoryTexter } from "./services.ts";
import { MemoryTable } from "./store/memory.ts";
import { Repo } from "./store/repo.ts";


const OPS = ["pradeep@neon1.tech", "neon1llc.test@gmail.com"];
const DANA = "neon1llc.test+usability.druiz@gmail.com";
const SAM = "neon1llc.test+usability.sokafor@gmail.com";
let repo: Repo;
let app: ReturnType<typeof createApp>;
let s: Awaited<ReturnType<typeof seedUsability>>;
let base: string;

beforeAll(async () => {
  repo = new Repo(new MemoryTable());
  s = await seedUsability(repo, { operators: OPS });
  base = `/t/${s.tenant.id}`;
  app = createApp({ cfg: { env: "local", publicUrl: "https://example.invalid", operatorEmails: OPS, devAuth: true }, repo, directory: new MemoryDirectory(), mailer: new MemoryMailer(), texter: new MemoryTexter(), storage: new MemoryStorage() });
});

async function call(who: string, method: string, path: string, body?: unknown) {
  const r = await app.request(`/1NEON/api${path}`, { method, headers: { "content-type": "application/json", "x-1neon": "1", "x-dev-user": who }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json: unknown;
  try { json = text ? JSON.parse(text) : undefined; } catch { json = text; }
  return { status: r.status, json };
}

const items = async (key: "order" | "books" | "menu") => repo.listItems(s.tenant.id, s.projects[key].id);

// An approval asks a real session to confirm it's the person (lib/kit.ts approving); on dev that is the emailed code
// the facilitator reads out. Here it is the same flag a confirmed session sets
async function confirmed(email: string) {
  const id = (await repo.userIdForEmail(email))!;
  const u = (await repo.getUser(id))!;
  await repo.saveUser({ ...u, strongAuth: true, version: u.version + 1 }, u.version);
}


describe("usability start states (docs/usability/scenarios-1neon.md)", () => {
  it("opens every page for Dana and Sam", async () => {
    for (const who of [DANA, SAM]) {
      for (const path of ["/me", base, `${base}/workspace`, `${base}/projects`, `${base}/docs`, `${base}/members`, `${base}/agreement`]) {
        const r = await call(who, "GET", path);
        expect(r.status, `${who} ${path}: ${JSON.stringify(r.json).slice(0, 200)}`).toBe(200);
      }
      for (const p of Object.values(s.projects)) expect((await call(who, "GET", `${base}/projects/${p.id}`)).status, `${who} ${p.key}`).toBe(200);
    }
  });

  it("U1: Dana's Home names the decision, the file, the invoice, and the handover", async () => {
    const home = (await call(DANA, "GET", `${base}/workspace`)).json as { waiting: { projectKey: string; action: string }[] };
    // Exactly these four, so the task has one right answer
    expect(home.waiting.map((w) => `${w.projectKey} ${w.action}`).sort()).toEqual(["BOOKS-1 pay", "MENU-1 accept", "ORDER-1 choose", "ORDER-1 upload"]);
  });

  it("U3: Dana can approve option B from the issued proposal", async () => {
    const before = await items("order");
    expect(before.some((i) => i.kind === "proposal" && i.status === "issued")).toBe(true);
    const b = before.find((i) => i.kind === "option" && i.title.startsWith("B."))!;
    await confirmed(DANA);
    const r = await call(DANA, "POST", `${base}/projects/${s.projects.order.id}/items/${b.id}/approve`, { version: b.version, conditions: "", signature: { typedName: "Dana Ruiz", consent: true } });
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBeLessThan(300);
    expect((await items("order")).find((i) => i.id === b.id)?.status).toBe("approved");
  });

  it("U4: the file request is Dana's and still open", async () => {
    const f = (await items("order")).find((i) => i.kind === "file_request")!;
    expect(f.assigneeId).toBe(s.people.dana.id);
    expect(f.status).toBe("open");
  });

  it("U5: the deposit invoice is issued, unpaid, and billed to Dana", async () => {
    const all = await items("books");
    const inv = all.find((i: Item) => i.kind === "invoice")!;
    expect(inv.status).toBe("issued");
    expect(all.some((i) => i.kind === "payment")).toBe(false);
    expect((inv.fields as { billTo: { name: string } }).billTo.name).toBe("Dana Ruiz");
  });

  it("U6: Dana can accept the handover, every step at once", async () => {
    await confirmed(DANA);
    const r = await call(DANA, "POST", `${base}/projects/${s.projects.menu.id}/handover/accept`, { note: "", signature: { typedName: "Dana Ruiz", consent: true } });
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBeLessThan(300);
    expect((await items("menu")).filter((i) => i.kind === "handoff").every((i) => i.fields.accepted)).toBe(true);
  });

  it("is a test organization, so it stays out of notices and counts", () => {
    expect(s.tenant.test).toBe(true);
    expect(s.tenant.tags).toContain("usability");
  });
});
