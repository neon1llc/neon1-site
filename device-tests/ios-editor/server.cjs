// The built site, with probe.js in each page, and the mailbox between the test (POST /__do) and the page (GET /__next)
const http = require("http"), fs = require("fs"), path = require("path");
const S = path.resolve(process.argv[2]), T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".pdf": "application/pdf" };
let waiting = null, queue = [], asked = new Map(), n = 0, out = null;
const send = (r, o) => { r.setHeader("Content-Type", "application/json"); r.end(JSON.stringify(o)); };
const next = () => { if (waiting && queue.length) { out = queue.shift(); send(waiting, out); waiting = null; } };
http.createServer((q, r) => {
  const p0 = decodeURIComponent(new URL(q.url, "http://x").pathname);
  // (asking again with a question still open means the question was lost on the way, so it's asked again)
  if (p0 === "/__next") { waiting?.end("{}"); waiting = r; if (out && asked.has(out.id)) { console.log("asked again", out.id); queue.unshift(out); } out = null; q.on("close", () => { if (waiting === r) waiting = null; }); return next(); }
  if (p0 === "/__do" || p0 === "/__done") {
    let b = "";
    q.on("data", (d) => { b += d; });
    q.on("end", () => {
      if (p0 === "/__done") { const { id, out } = JSON.parse(b); if (asked.has(id)) { send(asked.get(id), { out }); asked.delete(id); } return send(r, {}); }
      const id = ++n;
      asked.set(id, r);
      queue.push({ id, js: b });
      setTimeout(() => { if (asked.delete(id)) { queue = queue.filter((x) => x.id !== id); send(r, { out: { error: "the page did not answer" } }); } }, 15000);
      next();
    });
    return;
  }
  const f = path.join(S, p0.endsWith("/") ? p0 + "index.html" : p0);
  if (!f.startsWith(S) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.statusCode = 404; return r.end(); }
  let b = fs.readFileSync(f);
  if (f.endsWith(".html")) b = String(b).replace('<meta name="neon1-amplify" content="/amplify/v1" />', "").replace("<head>", `<head><script>${fs.readFileSync(path.join(__dirname, "probe.js"))}</script>`);
  r.setHeader("Cache-Control", "no-store");
  r.setHeader("Content-Type", T[path.extname(f)] || "application/octet-stream");
  r.end(b);
}).listen(8090, "127.0.0.1");
