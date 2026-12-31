// scripts/dev-page/dev.js - Shows the build this device gets from dev.neon1.tech, and the previews, newest first. After
// /__refresh (?fresh) it fetches the page you came from again, past the browser's copy, and goes back to it.
(async () => {
  const fresh = location.search === "?fresh";
  const picked = (/(?:^|; )n1preview=([a-z0-9-]+)/.exec(document.cookie) || [])[1];
  let builds = {};
  try { builds = await (await fetch("/media/dev.json", { cache: "reload" })).json(); } catch (error) { console.warn("no build list", error); }
  const key = picked && builds["branch:" + picked] ? "branch:" + picked : "release";
  const when = (at) => new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const about = (b) => [b?.version && `version ${b.version}`, b?.commit && `commit ${b.commit}`, b?.at && `deployed ${when(b.at)}`].filter(Boolean).join(" · ");
  document.getElementById("name").textContent = key === "release" ? "Regular dev" : key.slice(7);
  document.getElementById("now").textContent = fresh ? `Loading the newest. ${about(builds[key])}` : about(builds[key]);

  const newest = (a, b) => String(builds[b].at || "").localeCompare(String(builds[a].at || ""));
  for (const k of Object.keys(builds).filter((k) => k !== "release").sort(newest)) {
    const a = document.createElement("a");
    a.href = "/__preview?b=" + k.slice(7);
    if (k === key) a.setAttribute("aria-current", "true");
    const name = document.createElement("span"), detail = document.createElement("span");
    name.textContent = k.slice(7);
    detail.className = "small";
    detail.textContent = about(builds[k]);
    a.append(name, detail);
    const li = document.createElement("li");
    li.append(a);
    document.getElementById("list").append(li);
  }

  if (!fresh) return;
  // Back only to a page on this site, never to another address or to one of the /__ routes
  let back = "/";
  try {
    const from = new URL(document.referrer);
    if (from.origin === location.origin && !from.pathname.startsWith("/__") && !from.pathname.startsWith("/media/")) back = from.pathname + from.search + from.hash;
  } catch (error) { console.warn("nowhere to go back to", error); }
  const to = new URL(back, location.origin);
  if (to.origin !== location.origin) return;
  try { await fetch(to, { cache: "reload" }); } catch (error) { console.warn("could not fetch ahead", error); }
  setTimeout(() => location.replace(to), 1500);
})();
