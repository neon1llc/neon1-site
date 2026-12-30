// tools/change-trace.mjs - Reads a change with git and says what on a page it can alter: the selectors of every style rule that differs, every rule
// that uses a variable that differs, and the classes drawn by every script or page that differs. state-walk.mjs takes the answer to the screens.
// It errs wide: a change it can't follow to a class is answered with "everything".
// The idea of testing only what a change reaches is Chromatic's TurboSnap; it follows files to stories someone wrote, this follows rules to what is drawn.


import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";


const LOOKS = /\.css$/, DRAWS = /\.(tsx|jsx|ts|js|mjs|html)$/, NOT = /(^|\/)(node_modules|dist[\w-]*|vendor|test|tests|e2e|a11y|layout|scripts|infra|lambda|docs)\/|\.(test|spec|d)\.\w+$/;
// Past this share of all rules, going by class saves nothing
const MOST = 0.3;
// A line this long was written by a program. AROUND is how much of it beside a change is read along
const LONG = 400, AROUND = 80;


/** Every rule of a stylesheet as { on, selector, body }: `on` is the media or container around it, and nesting is written out */
export function rulesOf(css) {
  const out = [], text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const read = (i, up, on) => {
    let from = i, body = "", quote = "", deep = 0;
    for (; i < text.length; i++) {
      const c = text[i];
      if (quote) { if (c === quote && text[i - 1] !== "\\") quote = ""; continue; }
      if (c === '"' || c === "'") { quote = c; continue; }
      if (c === "(") deep++; else if (c === ")") deep--;
      if (deep > 0) continue;
      if (c === ";") { const said = text.slice(from, i).trim(); if (up !== null) body += `${said};`; else if (said) out.push({ on, selector: "", body: said }); from = i + 1; }
      else if (c === "{") {
        const head = text.slice(from, i).trim().replace(/\s+/g, " ");
        if (/^@(font-face|keyframes|property|counter-style|page|view-transition)/.test(head)) { let n = 1, j = i + 1; for (; j < text.length && n; j++) n += text[j] === "{" ? 1 : text[j] === "}" ? -1 : 0; out.push({ on, selector: "", body: `${head}{${text.slice(i + 1, j - 1).replace(/\s+/g, " ").trim()}}` }); i = j - 1; }
        else if (head[0] === "@") { const inner = read(i + 1, up, `${on} ${head}`.trim()); i = inner.at; if (up && inner.body) out.push({ on: `${on} ${head}`.trim(), selector: up, body: inner.body }); }
        else { const selector = head.includes("&") ? head.replaceAll("&", up ? `:is(${up})` : ":scope") : up ? `:is(${up}) ${head}` : head; const inner = read(i + 1, selector, on); i = inner.at; if (inner.body) out.push({ on, selector, body: inner.body }); }
        from = i + 1;
      } else if (c === "}") { const said = text.slice(from, i).trim(); if (said) body += `${said};`; return { at: i, body: body.replace(/\s+/g, " ") }; }
    }
    return { at: i, body };
  };
  read(0, null, "");
  return out;
}


const split = (text) => { const out = []; let deep = 0, now = ""; for (const x of text) { if ("([".includes(x)) deep++; if (")]".includes(x)) deep--; if (x === "," && !deep) { out.push(now.trim()); now = ""; } else now += x; } out.push(now.trim()); return out.filter(Boolean); };
const PAGE = /^(\*|html|body|:root|:scope|)$/;

/** A selector without anything that comes and goes: each part keeps its tag, its id, and its first class, so `.side.open .roll-btn.armed:hover` is
 * `.side .roll-btn`. It finds more than the rule does, never less */
export function lasting(selector) {
  const parts = [];
  // What :is() and :where() offer is written out, each choice by itself
  const open = /:(?:is|where)\(((?:[^()]|\([^()]*\))*)\)/.exec(selector);
  if (open) { const all = split(open[1]).flatMap((one) => { const before = selector.slice(0, open.index), after = selector.slice(open.index + open[0].length); return /[\w\])]$/.test(before) && /^[a-z]/i.test(one) ? lasting(before + after) : lasting(before + one + after); }); return [...new Set(all)]; }
  const plain = selector.replace(/::?[\w-]+\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, "").replace(/::?[\w-]+/g, (p) => (p === ":root" ? ":root" : "")).replace(/\[[^\]]*\]/g, "");
  for (const token of plain.replace(/\s*([>+~])\s*/g, " $1 ").trim().split(/\s+/)) {
    if (/^[>+~]$/.test(token)) { parts.push(token); continue; }
    const tag = /^[a-z][\w-]*/i.exec(token)?.[0] ?? "", id = /#[\w-]+/.exec(token)?.[0] ?? "", first = /\.[\w-]+/.exec(token)?.[0] ?? "";
    parts.push(token.startsWith(":root") ? ":root" : `${tag}${id}${first}` || "*");
  }
  while (/^[>+~]$/.test(parts[0])) parts.shift();
  while (/^[>+~]$/.test(parts.at(-1))) parts.pop();
  return [parts.join(" ").replace(/^:root (?=\S)(?![>+~])/, "") || "*"];
}

// The class or id nearest the end of a selector, or its tag when it has none: where it stands on a page
const named = (selector) => selector.match(/[.#][\w-]+/g)?.at(-1) ?? selector.split(/[\s>+~]+/).at(-1);


/** Two sets of rules, compared: the selectors that differ and the variables that differ */
export function differ(old, now) {
  const key = (r) => `${r.on}|${r.selector}|${r.body}`, count = (list) => { const m = new Map(); for (const r of list) m.set(key(r), (m.get(key(r)) ?? 0) + 1); return m; };
  const a = count(old), b = count(now), changed = [...old.filter((r) => (b.get(key(r)) ?? 0) < a.get(key(r))), ...now.filter((r) => (a.get(key(r)) ?? 0) < b.get(key(r)))];
  const vars = (list) => { const m = new Map(); for (const r of list) for (const [, name, value] of r.body.matchAll(/(--[\w-]+)\s*:\s*([^;]*)/g)) m.set(`${r.on}|${r.selector}|${name}`, value.trim()); return m; };
  const u = vars(old), v = vars(now), names = new Set(); for (const k of [...u.keys(), ...v.keys()]) if (u.get(k) !== v.get(k)) names.add(k.split("|").at(-1));
  // A rule that only sets variables is heard through the rules that use them
  const only = (r) => r.body.split(";").every((d) => !d.trim() || d.trim().startsWith("--"));
  return { rules: changed.filter((r) => r.selector && !only(r)), vars: names, whole: changed.filter((r) => !r.selector && !/^@(charset|import|layer)/.test(r.body)).map((r) => r.body.slice(0, 60)) };
}


/** The shared packages whose version a change moves, as [{ name, before, now }], each a folder of files. `before` is empty when the old one can't be had */
function moved(root, was, is) {
  const pins = (text) => { try { const p = JSON.parse(text); return { ...p.dependencies, ...p.devDependencies }; } catch { return {}; } }, out = new Map();
  // The pins in tokens/ are for copies kept in the repository, and those are compared as files of its own
  const manifests = ["package.json", ...["apps", "packages"].flatMap((d) => (existsSync(join(root, d)) ? readdirSync(join(root, d)).map((n) => `${d}/${n}/package.json`) : []))];
  for (const f of manifests) { const a = pins(was(f)), b = pins(is(f)); for (const name of Object.keys(b)) if (name.startsWith("@neon1llc/") && a[name] !== b[name]) out.set(name, a[name]); }
  return [...out].map(([name, version]) => {
    const now = join(root, "node_modules", name); let before = "";
    if (version && /^[\d.]+[\w.-]*$/.test(version)) try { const dir = mkdtempSync(join(tmpdir(), "was-")); execFileSync("npm", ["pack", `${name}@${version}`, "--silent", "--pack-destination", dir], { cwd: root, stdio: "ignore", timeout: 60_000 }); execFileSync("tar", ["-xzf", join(dir, readdirSync(dir)[0]), "-C", dir]); before = join(dir, "package"); } catch { /* not to be had: everything is looked at */ }
    return { name, before, now };
  });
}


/** The changed part of the lines taken out and put in. A generated file is one long line, so a long pair is cut to where the two differ, with a little around it */
export function changedPart(out, put) {
  if (out.length !== put.length || ![...out, ...put].some((l) => l.length > LONG)) return [...out, ...put].join("\n");
  return out.flatMap((a, i) => {
    const b = put[i], most = Math.min(a.length, b.length); let from = 0, till = 0;
    while (from < most && a[from] === b[from]) from++;
    while (till < most - from && a.at(-1 - till) === b.at(-1 - till)) till++;
    return [a, b].map((l) => l.slice(Math.max(0, from - AROUND), l.length - till + AROUND));
  }).join("\n");
}


/** What a change can alter on a page: { all, why, selectors, names, files, from }. `base` is the commit to compare the working files with.
 * `styles` and `source` are the folders the product draws from */
export function changeTrace({ root = process.cwd(), base, styles = ["."], source = ["."] }) {
  const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  const at = git("merge-base", base, "HEAD").trim(), was = (f) => { try { return git("show", `${at}:${f}`); } catch { return ""; } }, is = (f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), "utf8") : "");
  const inside = (f, dirs) => dirs.some((d) => d === "." || f === d || f.startsWith(`${d}/`));
  const files = git("diff", "--name-only", at).trim().split("\n").concat(git("ls-files", "--others", "--exclude-standard").trim().split("\n")).filter(Boolean);
  const out = { all: false, why: [], selectors: new Map(), names: new Set(), files: [], base: at };
  const everything = (why) => { out.all = true; out.why.push(why); };
  const add = (selector, from) => { for (const one of split(selector)) for (const s of lasting(one)) { if (s.split(/[\s>+~]+/).every((p) => PAGE.test(p))) { everything(`${from}: ${one}`); continue; } if (!out.selectors.has(s)) out.selectors.set(s, new Set()); out.selectors.get(s).add(from); out.names.add(named(s)); } };
  const walk = (dir, want, list = []) => { if (!existsSync(join(root, dir))) return list; for (const e of readdirSync(join(root, dir), { withFileTypes: true })) { const f = join(dir, e.name); if (/^(node_modules|\.git|dist.*|vendor)$/.test(e.name)) continue; if (e.isDirectory()) walk(f, want, list); else if (want.test(f)) list.push(f); } return list; };

  // Styles: the rules that differ, then the rules that use a variable that differs, and the variables those set in turn
  const sheets = styles.flatMap((d) => (LOOKS.test(d) ? [d] : walk(d, LOOKS))), every = sheets.flatMap((f) => rulesOf(is(f)).map((r) => ({ ...r, file: f })));
  const packages = moved(root, was, is).filter((p) => { if (p.before && existsSync(p.now)) return true; everything(`${p.name} moved, and its last version can't be read here`); return false; });
  const filesOf = (dir, list = [], at = dir) => { for (const e of readdirSync(at, { withFileTypes: true })) { const f = join(at, e.name); if (e.isDirectory()) { if (e.name !== "node_modules") filesOf(dir, list, f); } else list.push(relative(dir, f)); } return list; };
  const read = (f) => (existsSync(f) ? readFileSync(f, "utf8") : ""), pairs = packages.flatMap((p) => [...new Set([...filesOf(p.before), ...filesOf(p.now)])].filter((f) => !NOT.test(f) && !/(^|\/)tools\//.test(f)).map((f) => ({ name: `${p.name}/${f}`, f, old: read(join(p.before, f)), now: read(join(p.now, f)) })).filter((x) => x.old !== x.now));
  for (const p of packages) for (const f of filesOf(p.now).filter((x) => LOOKS.test(x) && !NOT.test(x))) every.push(...rulesOf(read(join(p.now, f))).map((r) => ({ ...r, file: `${p.name}/${f}` })));
  const vars = new Map(), compare = (f, a, b) => {
    const d = differ(rulesOf(a), rulesOf(b)); if (d.rules.length || d.vars.size || d.whole.length) out.files.push(f);
    for (const r of d.rules) add(r.selector, f);
    for (const v of d.vars) vars.set(v, f);
    for (const w of d.whole) everything(`${f}: ${w}`);
  };
  for (const p of pairs.filter((x) => LOOKS.test(x.f))) compare(p.name, p.old, p.now);
  for (const f of files.filter((x) => LOOKS.test(x) && inside(x, styles))) compare(f, was(f), is(f));
  for (const [name, from] of vars) for (const r of every) if (new RegExp(`var\\(\\s*${name}\\s*[,)]`).test(r.body)) {
    for (const [, mine] of r.body.matchAll(/(--[\w-]+)\s*:[^;]*var\(/g)) if (new RegExp(`${mine}\\s*:[^;]*var\\(\\s*${name}\\s*[,)]`).test(r.body) && !vars.has(mine)) vars.set(mine, from);
    if (r.body.split(";").some((d) => !d.trim().startsWith("--") && d.includes(`var(${name}`))) add(r.selector, `${from} (${name})`);
  }

  // Scripts and pages: the classes on the changed lines, else the file's, else those of the files that use it
  const classes = new Set(every.flatMap((r) => r.selector.match(/\.[\w-]+/g) ?? []).map((c) => c.slice(1)));
  const drawnIn = (text) => new Set([...text.matchAll(/["'`]([^"'`\n]*)["'`]/g)].flatMap((m) => m[1].split(/[\s.${}?:]+/)).filter((w) => classes.has(w)));
  // A package's script: the classes on the lines that differ, else all of the file's
  for (const p of pairs.filter((x) => DRAWS.test(x.f))) {
    const a = new Set(p.old.split("\n")), b = new Set(p.now.split("\n")), lines = [...a].filter((l) => !b.has(l)).concat([...b].filter((l) => !a.has(l))).filter((l) => !/^\s*(\/\/|\*|\/\*|$)/.test(l)); if (!lines.length) continue;
    out.files.push(p.name); let found = drawnIn(lines.join("\n")); if (!found.size) found = drawnIn(p.now);
    if (!found.size && /\.(tsx|jsx)$/.test(p.f)) everything(`${p.name}: no class to follow`);
    for (const c of found) add(`.${c}`, p.name);
  }
  const code = files.filter((f) => DRAWS.test(f) && !NOT.test(f) && inside(f, source));
  if (code.length) {
    const all = source.flatMap((d) => walk(d, DRAWS)).filter((f) => !NOT.test(f)), text = new Map(all.map((f) => [f, is(f)]));
    const users = (f) => { const name = f.replace(/\.\w+$/, ""); return all.filter((g) => g !== f && [...text.get(g).matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].some(([, to]) => to.startsWith(".") && relative(root, resolve(root, dirname(g), to)).replace(/\.\w+$/, "") === name)); };
    for (const f of code) {
      const hunks = git("diff", "--unified=0", at, "--", f).split(/^@@.*$/m).slice(1).map((h) => h.split("\n"));
      const side = (h, sign) => h.filter((l) => l.startsWith(sign)), lines = hunks.map((h) => changedPart(side(h, "-"), side(h, "+"))).join("\n");
      // Comments alone draw nothing
      if (lines && lines.split("\n").every((l) => /^[+-]\s*(\/\/|\*|\/\*|<!--|$)/.test(l))) continue;
      out.files.push(f);
      let found = drawnIn(lines); if (!found.size) found = drawnIn(is(f) || was(f));
      for (let ring = [f], seen = new Set(ring), i = 0; !found.size && i < 3; i++) { ring = ring.flatMap(users).filter((g) => !seen.has(g) && seen.add(g)); found = new Set(ring.flatMap((g) => [...drawnIn(text.get(g))])); }
      if (!found.size) { if (/\.(tsx|jsx|html)$/.test(f)) everything(`${f}: no class to follow`); continue; }
      for (const c of found) add(`.${c}`, f);
    }
  }
  if (out.selectors.size > every.length * MOST) everything(`${out.selectors.size} of ${every.length} rules`);
  for (const p of packages) rmSync(dirname(p.before), { recursive: true, force: true });
  return { ...out, selectors: [...out.selectors.keys()], from: Object.fromEntries([...out.selectors].map(([s, f]) => [s, [...f]])), names: [...out.names] };
}
