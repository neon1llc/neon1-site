#!/usr/bin/env node

// scripts/bundle.mjs - Joins each built page's stylesheets, and its deferred scripts, into as few files as keep their order. What every page has
// is joined apart from what one kind of page adds, so going from one part of the site to another downloads only what is new.
// Usage: node scripts/bundle.mjs [--in-place] SITE_DIR
//
// Runs on a built copy of the site (the dev build, or the release build in CI), not on a working src/app/public, whose pages keep naming
// each file so they stay easy to read and edit. The one tool it fetches is a pinned esbuild, which strips comments and shortens the built scripts and
// stylesheets (never the sources or the vendored files). The joined files are named by a hash of their bytes,
// under /b/, so pages that load the same set share one file. The separate files stay in the build: 1NEON loads /shared/ from here, and
// pages import some scripts on demand.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { scaleCss, scaleQuery } from "./desktop-scale.mjs";


const args = process.argv.slice(2), inPlace = args.includes("--in-place"), site = args.find((a) => !a.startsWith("--"));
if (!site || !existsSync(site)) { console.error("usage: node scripts/bundle.mjs [--in-place] SITE_DIR"); process.exit(2); }
// The tracked pages are left alone, since bundling rewrites them; the release build, a throwaway checkout, says --in-place
if (resolve(site) === resolve("src/app/public") && !inPlace) { console.error("bundle: refusing to rewrite src/app/public; run it on a build (make dev-build), or pass --in-place in a throwaway checkout"); process.exit(2); }
const OUT = "b";
const ESBUILD = "esbuild@0.28.2";
// Files that stay their own. The shared frame (menu, footer year) runs first, so the menu answers without waiting on Motion and the views
// (index.html says why). css/first.css is the first paint's ground and bar, and stays a file of its own so they hold when another sheet fails to arrive
const ALONE = new Set(["/js/frame.js", "/css/first.css"]);
const SKIP = new Set(["standby", OUT, "1NEON"]); // standby is its own page set; 1NEON is another app

// Every built page, except the folders above
function pages(dir, top = true) {
  const found = [];
  for (const name of readdirSync(dir)) {
    if (top && SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) found.push(...pages(p, false));
    else if (name.endsWith(".html")) found.push(p);
  }
  return found;
}

// A site file by its root-relative URL
const read = (url) => readFileSync(join(site, url.replace(/^\//, "")), "utf8");
const written = new Map();
// One joined file, named by its content; the same set from another page reuses it
function emit(ext, body, module = false) {
  const name = `/${OUT}/${createHash("sha256").update(body).digest("hex").slice(0, 12)}.${ext}`;
  if (!written.has(name)) {
    // A joined script that doesn't parse (two files importing one name from different places) fails the build, not the page
    if (ext === "js") {
      const r = spawnSync(process.execPath, [`--input-type=${module ? "module" : "commonjs"}`, "--check", "-"], { input: body });
      if (r.status !== 0) { console.error(`bundle: ${name} does not parse\n${r.stderr}`); process.exit(1); }
    }
    mkdirSync(join(site, OUT), { recursive: true }); writeFileSync(join(site, name.slice(1)), body); written.set(name, body.length);
  }
  return name;
}

// CSS comments out, strings kept whole (a "/*" inside quotes is text, not a comment)
function stripCss(css) {
  let out = "", i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === '"' || c === "'") { let j = i + 1; while (j < css.length && css[j] !== c) j += css[j] === "\\" ? 2 : 1; out += css.slice(i, j + 1); i = j + 1; }
    else if (c === "/" && css[i + 1] === "*") { const end = css.indexOf("*/", i + 2); i = end < 0 ? css.length : end + 2; }
    else { out += c; i++; }
  }
  return out.replace(/\n\s*\n+/g, "\n").trim() + "\n";
}

// The files on every page that has any of its kind. A joined file ends where a run of these starts or stops
const everywhere = { css: new Set(), js: new Set() };
function findEverywhere(all) {
  const sheets = all.map((html) => sheetsOf(html).map((m) => m[1])).filter((l) => l.length > 1);
  const scripts = all.map((html) => [...html.matchAll(SCRIPT)].map((m) => m[1] || m[2] || m[3])).filter((l) => l.length > 1);
  for (const [kind, lists] of [["css", sheets], ["js", scripts]]) for (const url of lists[0] ?? []) if (lists.length > 1 && lists.every((l) => l.includes(url))) everywhere[kind].add(url);
}

// The stylesheets in <head> that are plain links to a site file (no media, no other attributes); those inside <noscript> stay
const CSS_LINK = /<link rel="stylesheet" href="(\/[\w./-]+\.css)" ?\/?>\n?[ \t]*/g;
function sheetsOf(html) {
  const quiet = html.slice(0, Math.max(0, html.indexOf("</head>"))).replace(/<noscript>[\s\S]*?<\/noscript>/g, (m) => " ".repeat(m.length)); // same offsets, without noscript
  return [...quiet.matchAll(CSS_LINK)].filter((m) => existsSync(join(site, m[1].slice(1))) && !ALONE.has(m[1]));
}
function bundleCss(html) {
  const hits = sheetsOf(html);
  if (hits.length < 2) return html;
  const runs = [];
  for (const m of hits) {
    const shared = everywhere.css.has(m[1]), prev = runs.at(-1);
    if (prev?.shared === shared) prev.hits.push(m); else runs.push({ shared, hits: [m] });
  }
  // Cut from the last to the first, so earlier offsets hold; each joined link takes its first one's place
  let out = html;
  for (const { hits: run } of runs.reverse()) {
    const name = emit("css", run.map((m) => `/* ${m[1]} */\n` + stripCss(read(m[1]))).join(""));
    for (const m of run.slice(1).reverse()) out = out.slice(0, m.index) + out.slice(m.index + m[0].length);
    const [first] = run;
    out = out.slice(0, first.index) + `<link rel="stylesheet" href="${name}" />\n  ` + out.slice(first.index + first[0].length);
  }
  return out;
}

// A deferred script tag: a module, or a classic script with defer; its kind and source
const SCRIPT = /<script (?:type="module" src="(\/[\w./-]+\.js)"|src="(\/[\w./-]+\.js)" defer|defer src="(\/[\w./-]+\.js)")><\/script>/g;
// What is imported holds no quote or semicolon, so the match can't run from a side-effect import into the next statement
const IMPORT = /^import\s+(?:([^"';]*?)\s+from\s+)?["']([^"']+)["'];?[ \t]*$/gm;

// A module's static imports, with relative paths made absolute; null when it can't join others (it exports)
function moduleParts(url) {
  const src = read(url);
  if (/^export\s/m.test(src)) return null;
  const imports = [];
  const body = src.replace(IMPORT, (_, what, spec) => {
    imports.push({ what: (what || "").replace(/\s+/g, " ").trim(), spec: spec.startsWith(".") ? posix.join(posix.dirname(url), spec) : spec });
    return "";
  });
  return { body, imports };
}

// Each file runs on its own: an error in one is reported, as a separate script's would be, and the next still runs. The block keeps each
// file's top-level names its own, as separate files had them
const guard = (url, code) => `//! ${url}\ntry {\n${code.replace(/\/\/# sourceMappingURL=\S+\s*$/, "")}\n} catch (e) { setTimeout(() => { throw e; }); }\n`;

// Runs of deferred scripts of one kind, side by side in the page, become one file of that kind. Classic deferred scripts and modules run in
// page order together, so a run stops where the kind changes and the order stays as it was. The joined file takes the first one's place
function bundleJs(html) {
  const tags = [...html.matchAll(SCRIPT)].map((m) => ({ m, url: m[1] || m[2] || m[3], module: !!m[1] })).filter((t) => !ALONE.has(t.url));
  if (tags.length < 2) return { html, preload: [] };
  const runs = [];
  for (const t of tags) {
    const parts = t.module ? moduleParts(t.url) : { body: read(t.url), imports: [] };
    // A strict classic script reads the same as a module (no globals of its own, no sloppy-mode rules), so it can join a run of modules
    if (!t.module && /["']use strict["']/.test(parts.body)) t.module = true;
    const prev = runs.at(-1);
    // Only tags with nothing but whitespace and comments between them join a run
    const touching = prev && /^\s*$/.test(html.slice(prev.at(-1).m.index + prev.at(-1).m[0].length, t.m.index).replace(/<!--[\s\S]*?-->/g, ""));
    if (parts && prev && touching && prev[0].module === t.module && prev[0].parts && everywhere.js.has(prev[0].url) === everywhere.js.has(t.url)) prev.push({ ...t, parts });
    else runs.push([{ ...t, parts }]);
  }
  const preload = new Set();
  let out = html;
  for (const run of runs.reverse()) {
    if (run.length < 2) continue;
    let body;
    if (run[0].module) {
      const seen = new Map(), named = new Map();
      // Two files may name the same thing from one module, each in a list of its own, so the lists of plain names are joined by module
      for (const t of run) for (const i of t.parts.imports) {
        const names = /^\{([^}]*)\}$/.exec(i.what)?.[1].split(",").map((n) => n.trim()).filter(Boolean);
        if (!names) { seen.set(`${i.what}|${i.spec}`, i); continue; }
        if (!named.has(i.spec)) { named.set(i.spec, new Set()); seen.set(`{}|${i.spec}`, i); }
        for (const n of names) named.get(i.spec).add(n);
      }
      const head = [...seen].map(([key, i]) => (key.startsWith("{}|") ? `import { ${[...named.get(i.spec)].join(", ")} } from "${i.spec}";` : i.what ? `import ${i.what} from "${i.spec}";` : `import "${i.spec}";`)).join("\n");
      for (const i of seen.values()) preload.add(i.spec);
      body = (head ? head + "\n" : "") + run.map((t) => guard(t.url, t.parts.body)).join("");
    } else body = run.map((t) => guard(t.url, t.parts.body)).join("");
    const name = emit("js", body, run[0].module);
    const tag = run[0].module ? `<script type="module" src="${name}"></script>` : `<script defer src="${name}"></script>`;
    const start = run[0].m.index, end = run.at(-1).m.index + run.at(-1).m[0].length;
    out = out.slice(0, start) + tag + out.slice(end);
  }
  return { html: out, preload: [...preload] };
}

// A plain script in the body (js/hero-for.js, js/sheet-fit.js) sets up what's above it before the first paint. Fetched only when the parser
// reaches it, it can arrive after the joined stylesheet and the page is drawn once without it, then again: so it is asked for in the head,
// ahead of the stylesheet
function preloadBodyScripts(html) {
  const headEnd = html.indexOf("</head>");
  const urls = [...html.slice(headEnd).matchAll(/<script src="(\/[\w./-]+\.js)"><\/script>/g)].map((m) => m[1]).filter((u) => !html.slice(0, headEnd).includes(`href="${u}"`));
  const at = html.search(/<link rel="stylesheet"/);
  if (!urls.length || at < 0 || at > headEnd) return html;
  return html.slice(0, at) + urls.map((u) => `<link rel="preload" href="${u}" as="script" />\n  `).join("") + html.slice(at);
}

// The joined modules' own imports are fetched with the page, not after the joined file arrives
function addPreloads(html, urls) {
  const missing = urls.filter((u) => !html.includes(`href="${u}"`));
  if (!missing.length) return html;
  return html.replace(/\n[ \t]*<\/head>/, (end) => "\n" + missing.map((u) => `  <link rel="modulepreload" href="${u}" />`).join("\n") + end);
}

// Every script and stylesheet the site serves as its own, minified where it lies; vendored files keep the bytes the manifest records.
// A joined file is then renamed for its new bytes, and the pages follow
function minify() {
  const found = [];
  const walk = (dir, top) => {
    for (const name of readdirSync(dir)) {
      if (name === "vendor" || name === "1NEON" || (top && name === "standby")) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p, false);
      else if (/\.(m?js|css)$/.test(name) && !/\.min\./.test(name)) found.push(p);
    }
  };
  walk(site, true);
  // The white rabbit's files keep their names: its browser checks find the render loop by the function's name
  const rabbit = (p) => /[\\/]white-rabbit[\w-]*\.js$/.test(p);
  for (const [files, how] of [[found.filter((p) => !rabbit(p)), ["--minify"]], [found.filter(rabbit), ["--minify-whitespace", "--minify-syntax"]]]) {
    if (!files.length) continue;
    const r = spawnSync("npx", ["--yes", ESBUILD, ...files, ...how, "--charset=utf8", "--target=es2022", "--log-level=warning", "--allow-overwrite", `--outbase=${site}`, `--outdir=${site}`], { encoding: "utf8" });
    if (r.status !== 0) { console.error(`bundle: minify failed\n${r.stderr}`); process.exit(1); }
  }
  const renamed = [];
  for (const name of [...written.keys()]) {
    const body = read(name), next = `/${OUT}/${createHash("sha256").update(body).digest("hex").slice(0, 12)}.${name.split(".").pop()}`;
    renameSync(join(site, name.slice(1)), join(site, next.slice(1)));
    renamed.push([name, next]);
    written.delete(name);
    written.set(next, Buffer.byteLength(body));
  }
  for (const file of pages(site)) {
    const html = readFileSync(file, "utf8");
    const out = renamed.reduce((h, [a, b]) => h.replaceAll(`"${a}"`, `"${b}"`), html);
    if (out !== html) writeFileSync(file, out);
  }
}

// The desktop size (scripts/desktop-scale.mjs, a copy of the one in @neon1llc/tokens).
// A script's matchMedia width moves with the stylesheets', or the two disagree about which layout is showing
const MEDIA = /matchMedia\((["'])([^"'\n]*(?:min|max)-width:[^"'\n]*)\1\)/g;
function scaleSheets(dir, top = true) {
  for (const name of readdirSync(dir)) {
    if (name === "vendor" || (top && SKIP.has(name))) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) scaleSheets(p, false);
    else if (name.endsWith(".css")) writeFileSync(p, scaleCss(readFileSync(p, "utf8"), { root: name === "neon1.css" }));
    else if (/\.m?js$/.test(name) && !/\.min\./.test(name)) writeFileSync(p, readFileSync(p, "utf8").replace(MEDIA, (_, q, list) => `matchMedia(${q}${scaleQuery(list)}${q})`));
  }
}
scaleSheets(site);

let changed = 0, before = 0, after = 0;
// Stylesheet and script tags on a page, for the before-and-after count
const countTags = (h) => (h.match(/<link rel="stylesheet"|<script [^>]*src=/g) || []).length;
const built = pages(site);
findEverywhere(built.map((file) => readFileSync(file, "utf8")));
for (const file of built) {
  const html = readFileSync(file, "utf8");
  const css = bundleCss(html);
  const { html: js, preload } = bundleJs(css);
  const done = preloadBodyScripts(addPreloads(js, preload));
  if (done !== html) { writeFileSync(file, done); changed++; before += countTags(html); after += countTags(done); }
}
minify();

console.log(`bundle: ${changed} pages, ${before} stylesheet and script tags down to ${after}, ${written.size} joined files in /${OUT}/ (${[...written.values()].reduce((a, b) => a + b, 0) >> 10} KB before compression)`);
for (const [name, size] of written) console.log(`  ${name} ${size >> 10} KB`);

