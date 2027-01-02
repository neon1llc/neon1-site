// scripts/bundle.test.mjs - Checks that every import in a joined module has an absolute path, since the file is served from /b/.
// Usage: node --test scripts/bundle.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scaleQuery } from "./desktop-scale.mjs";

const bundler = fileURLToPath(new URL("./bundle.mjs", import.meta.url));

test("a side-effect import and the imports after it all get absolute paths", (t) => {
  const root = mkdtempSync(join(tmpdir(), "bundle-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const site = join(root, "site"), bin = join(root, "bin");
  mkdirSync(join(site, "js"), { recursive: true });
  mkdirSync(bin);
  // The bundler fetches esbuild through npx; a stub that does nothing keeps the test off the network
  writeFileSync(join(bin, "npx"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(bin, "npx"), 0o755);

  // Two module scripts side by side, so they are joined
  writeFileSync(join(site, "index.html"), '<html>\n<head>\n</head>\n<body>\n<script type="module" src="/js/one.js"></script>\n<script type="module" src="/js/two.js"></script>\n</body>\n</html>\n');
  writeFileSync(join(site, "js/one.js"), 'import "./a.js";\nimport { x } from "./b.js";\nconsole.log(x);\n');
  writeFileSync(join(site, "js/two.js"), 'import c from "./c.js";\nimport * as d from "./d.js";\nimport {\n  y,\n  z\n} from "./e.js";\nconsole.log(c, d, y, z);\n');

  const run = spawnSync(process.execPath, [bundler, site], { encoding: "utf8", env: { ...process.env, PATH: bin + delimiter + process.env.PATH } });
  assert.equal(run.status, 0, run.stderr);

  const joined = /<script type="module" src="\/(b\/\w+\.js)"><\/script>/.exec(readFileSync(join(site, "index.html"), "utf8"))?.[1];
  assert.ok(joined, "the two modules were not joined");
  const imports = readFileSync(join(site, joined), "utf8").split("\n").filter((line) => line.startsWith("import"));
  assert.deepEqual(imports, [
    'import "/js/a.js";',
    'import { x } from "/js/b.js";',
    'import c from "/js/c.js";',
    'import * as d from "/js/d.js";',
    'import { y, z } from "/js/e.js";',
  ]);
});

test("two joined files may take the same name from one module", (t) => {
  const root = mkdtempSync(join(tmpdir(), "bundle-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const site = join(root, "site"), bin = join(root, "bin");
  mkdirSync(join(site, "js"), { recursive: true });
  mkdirSync(bin);
  writeFileSync(join(bin, "npx"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(bin, "npx"), 0o755);
  writeFileSync(join(site, "index.html"), '<html>\n<head>\n</head>\n<body>\n<script type="module" src="/js/one.js"></script>\n<script type="module" src="/js/two.js"></script>\n</body>\n</html>\n');
  writeFileSync(join(site, "js/one.js"), 'import { x, y } from "./b.js";\nconsole.log(x, y);\n');
  writeFileSync(join(site, "js/two.js"), 'import { y, z as w } from "./b.js";\nconsole.log(y, w);\n');

  const run = spawnSync(process.execPath, [bundler, site], { encoding: "utf8", env: { ...process.env, PATH: bin + delimiter + process.env.PATH } });
  assert.equal(run.status, 0, run.stderr);
  const joined = /<script type="module" src="\/(b\/\w+\.js)"><\/script>/.exec(readFileSync(join(site, "index.html"), "utf8"))?.[1];
  const imports = readFileSync(join(site, joined), "utf8").split("\n").filter((line) => line.startsWith("import"));
  assert.deepEqual(imports, ['import { x, y, z as w } from "/js/b.js";']);
});

test("a script's width query follows the stylesheets' desktop size", (t) => {
  const site = mkdtempSync(join(tmpdir(), "bundle-test-"));
  t.after(() => rmSync(site, { recursive: true, force: true }));
  mkdirSync(join(site, "bin"));
  writeFileSync(join(site, "bin/npx"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(site, "bin/npx"), 0o755);
  writeFileSync(join(site, "a.js"), 'matchMedia("(min-width: 1041px)"); matchMedia("(prefers-reduced-motion: reduce)");\n');
  const run = spawnSync(process.execPath, [bundler, site], { encoding: "utf8", env: { ...process.env, PATH: join(site, "bin") + delimiter + process.env.PATH } });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readFileSync(join(site, "a.js"), "utf8"), `matchMedia("${scaleQuery("(min-width: 1041px)")}"); matchMedia("(prefers-reduced-motion: reduce)");\n`);
});

test("what every page has is joined apart, so the next page downloads only what it adds", (t) => {
  const site = mkdtempSync(join(tmpdir(), "bundle-test-"));
  t.after(() => rmSync(site, { recursive: true, force: true }));
  for (const d of ["bin", "css"]) mkdirSync(join(site, d));
  writeFileSync(join(site, "bin/npx"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(site, "bin/npx"), 0o755);
  const sheets = { "a.html": ["base", "bar", "home", "look"], "b.html": ["base", "bar", "post", "look"] };
  for (const name of ["base", "bar", "home", "post", "look"]) writeFileSync(join(site, `css/${name}.css`), `.${name} { color: red; }\n`);
  for (const [page, names] of Object.entries(sheets)) writeFileSync(join(site, page), `<html>\n<head>\n${names.map((n) => `  <link rel="stylesheet" href="/css/${n}.css" />\n`).join("")}</head>\n</html>\n`);
  const run = spawnSync(process.execPath, [bundler, site], { encoding: "utf8", env: { ...process.env, PATH: join(site, "bin") + delimiter + process.env.PATH } });
  assert.equal(run.status, 0, run.stderr);
  const [a, b] = Object.keys(sheets).map((page) => [...readFileSync(join(site, page), "utf8").matchAll(/href="\/(b\/\w+\.css)"/g)].map((m) => m[1]));
  const rules = (files) => files.map((f) => [...readFileSync(join(site, f), "utf8").matchAll(/^\.(\w+)/gm)].map((m) => m[1]));
  assert.deepEqual(rules(a), [["base", "bar"], ["home"], ["look"]]);
  assert.deepEqual(rules(b), [["base", "bar"], ["post"], ["look"]]);
  assert.deepEqual([a[0], a[2]], [b[0], b[2]]);
});

// The bundler rewrites only static imports: a relative import() in a joined script asks for a file under /b/ that isn't there
test("no script loads another by a relative import()", () => {
  const js = fileURLToPath(new URL("../src/app/public/js/", import.meta.url));
  const relative = readdirSync(js).filter((n) => n.endsWith(".js") && /\bimport\(\s*["'`]\./.test(readFileSync(join(js, n), "utf8")));
  assert.deepEqual(relative, []);
});
