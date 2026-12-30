// scripts/static-server.cjs - Serves a built site to the browser checks on a free loopback port, the way the CDN does.

"use strict";
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { extname, join, resolve, sep } = require("node:path");

const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".xml": "application/xml", ".txt": "text/plain", ".pdf": "application/pdf", ".woff2": "font/woff2", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".m4a": "audio/mp4",
  ".glb": "model/gltf-binary",
};

// The shape of production's policy (neon1-aws-core): scripts, styles, fonts, and connections from the site itself, and images
// from the site or data: URLs. Inline scripts, styles, and handlers are blocked
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'";

/** Serves `dir` and resolves to { base, server }. A folder's address answers with its index.html. `headers` go on every answer,
 * and `missing` is the 404's page. `answer(path, req)` may return { type, body } for an address with no file, and
 * `edit(body, { path, html, req })` returns what to send for a file, or null for a 404. Either may be async */
async function serve(dir, { headers = {}, missing = "", answer, edit } = {}) {
  const root = resolve(dir);
  const reply = async (req) => {
    const path = decodeURIComponent(new URL(req.url, "http://site").pathname);
    const made = await answer?.(path, req);
    if (made) return [200, made.type ?? TYPES[".html"], made.body];
    const file = join(root, path.endsWith("/") ? `${path}index.html` : path);
    let body = file.startsWith(root + sep) ? await readFile(file).catch(() => null) : null;
    if (body !== null && edit) body = await edit(body, { path, html: extname(file) === ".html", req });
    return body === null ? [404, TYPES[".html"], missing] : [200, TYPES[extname(file)] ?? "application/octet-stream", body];
  };
  const server = createServer(async (req, res) => {
    const [status, type, body] = await reply(req);
    res.writeHead(status, { "content-type": type, "content-length": Buffer.byteLength(body), ...headers }).end(body);
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return { base: `http://127.0.0.1:${server.address().port}`, server };
}

module.exports = { CSP, serve };
