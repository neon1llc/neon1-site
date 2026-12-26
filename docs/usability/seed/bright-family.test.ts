// docs/usability/seed/bright-family.test.ts (neon1-site) - The Lee family's start state (bright-family.jsonl) replayed
// in process against bright's real app on memory storage, then each task's main path (B1 to B4) taken through the API.
// Runs inside a neon1-bright checkout, beside the driver's own test, with neon1-site checked out next to it:
//   cp docs/usability/seed/bright-family.test.ts ../neon1-bright/apps/api/src/usability.test.ts
//   cd ../neon1-bright/apps/api && NEON1_SITE=../../../neon1-site npx vitest run src/usability.test.ts

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { markMachine } from "./testhouse.ts";
import { browser, setup } from "./test-helpers.ts";

const dir = new URL("../../../", import.meta.url);
const site = resolve(process.env.NEON1_SITE ?? "../../../neon1-site");
// Both scripts are plain JS, loaded by path so the type checker leaves them alone
const driver = await import(new URL("scripts/replay-scenario.mjs", dir).href);
const seed = await import(pathToFileURL(resolve(site, "docs/usability/seed/bright.mjs")).href);
const bank = JSON.parse(readFileSync(new URL("packages/learning/src/items.json", dir), "utf8")).items;

// The driver's transport, straight to the app (as replay-scenario.test.ts does it)
function inProcess(s: ReturnType<typeof setup>) {
  const jars = new Map<string, ReturnType<typeof browser>>();
  const of = (actor: string) => jars.get(actor) ?? (jars.set(actor, browser(s.app)), jars.get(actor)!);
  return {
    call: async (actor: string, method: string, path: string, body?: unknown) => of(actor)(path, method, body),
    inviteToken: async () => { throw new Error("the start state mails no invitation"); },
    machineSignIn: async (actor: string, email: string) => {
      const call = of(actor);
      if (!(await call("/me")).body?.person) {
        await call("/auth/start", "POST", { email });
        await call("/auth/code", "POST", { code: "000000" });
      }
      if ((await call("/me")).status !== 200) await call("/auth/code", "POST", { code: "000000" });
      await markMachine(s.table, (await call("/me")).body.person.id);
    },
  };
}

let io: ReturnType<typeof inProcess>;
let ava: string;
const jordan = (method: string, path: string, body?: unknown) => io.call("jordan", method, path, body);

beforeAll(async () => {
  const s = setup();
  io = inProcess(s);
  const scenario = driver.parseScenario(seed.fillTimes(readFileSync(resolve(site, "docs/usability/seed/bright-family.jsonl"), "utf8")));
  driver.resolveCast(scenario.header, "t1", "tutor@example.test");
  const lines: string[] = [];
  const out = await driver.runScenario(scenario, io, { bank, log: (l: string) => lines.push(l) });
  expect(out.divergences, lines.filter((l) => l.startsWith("x")).join("\n")).toEqual([]);
  ava = (await jordan("GET", "/family")).body.learners[0].id;
}, 60_000);


describe("usability start state BRT-U01 (docs/usability/scenarios-bright.md)", () => {
  it("fills every time mark with a real moment", () => {
    const filled = seed.fillTimes("{ago:8d 16:00} {in:6d 16:00} {date:+3d}", Date.parse("2026-12-22T23:00:00Z"));
    // 16:00 in New York in December is 21:00 UTC
    expect(filled).toBe("2026-12-14T21:00:00.000Z 2026-12-28T21:00:00.000Z 2026-12-25");
  });

  it("B2 and B3: Jordan's Home shows the next session, the last recap and its to-do, and the open assignment", async () => {
    const home = (await jordan("GET", "/home")).body;
    const f = home.family[0];
    expect(f.name).toBe("Ava");
    expect(f.nextSession.plan).toBe("Estimating");
    expect(f.lastRecap.next).toMatch(/mental math/);
    expect(f.assignments.open).toBe(1);
  });

  it("B3: Jordan can write to the tutor in Ava's conversation", async () => {
    const r = await jordan("POST", `/learners/${ava}/messages`, { text: "Could we move next week's session to Wednesday?" });
    expect(r.status).toBe(201);
    const t = (await jordan("GET", `/learners/${ava}/teaching`)).body;
    expect(t.messages.map((m: { text: string }) => m.text)).toContain("Could we move next week's session to Wednesday?");
  });

  it("B1: Jordan can add a second child with consent for Learning only and sign them in on a device", async () => {
    const theo = await jordan("POST", "/family/children", { name: "Theo", birth: { year: 2020, month: 2 } });
    expect(theo.status).toBe(201);
    expect((await jordan("POST", `/learners/${theo.body.id}/consent`, { notice: "bright-guardian-v2", purposes: ["learning"] })).body.state).toBe("verified");
    const code = await jordan("POST", `/learners/${theo.body.id}/codes`, {});
    expect(code.status).toBe(201);
    expect((await io.call("theo", "POST", "/auth/child", { code: code.body.code, device: "Theo's tablet" })).status).toBe(200);
  });

  it("B4: withdrawing, then giving consent for Learning only, ends tutoring, keeps Ava's data, and signs her tablet out", async () => {
    expect((await jordan("POST", `/learners/${ava}/consent/withdraw`, {})).body).toMatchObject({ state: "withdrawn", graceDays: 30 });
    expect((await jordan("GET", `/learners/${ava}/erase`)).body).toMatchObject({ scheduled: true, reason: "withdrawn" });
    expect((await jordan("POST", `/learners/${ava}/consent`, { notice: "bright-guardian-v2", purposes: ["learning"] })).body.state).toBe("verified");
    expect((await jordan("GET", `/learners/${ava}/erase`)).body.scheduled).toBe(false);
    const fam = (await jordan("GET", "/family")).body.learners.find((l: { id: string }) => l.id === ava);
    expect(fam.consent.purposes).toEqual(["learning"]);
    expect(fam.teaching).toBe(false);
    expect(fam.devices).toHaveLength(0);
    // The tutor no longer reaches Ava's tutoring page
    expect((await io.call("tutor", "GET", `/learners/${ava}/teaching`)).status).toBe(404);
  });
});
