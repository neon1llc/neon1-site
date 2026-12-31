// scripts/dev-page/dev.js - Shows the build this device gets from dev.neon1.tech. After /__refresh (?fresh) it fetches
// the page you came from again, past the browser's copy, and goes back to it.
(async () => {
  const fresh = location.search === "?fresh";
  const picked = (/(?:^|; )n1preview=([a-z0-9-]+)/.exec(document.cookie) || [])[1];
  let builds = {};
  try { builds = await (await fetch("/media/dev.json", { cache: "reload" })).json(); } catch (error) { console.warn("no build list", error); }
  const key = picked && builds["branch:" + picked] ? "branch:" + picked : "release";
  const label = (k) => (k === "release" ? "regular dev" : "preview " + k.slice(7));
  const about = (b) => (b?.version ? `version ${b.version}, commit ${b.commit}, deployed ${new Date(b.at).toLocaleString("en-US")}` : "build details not recorded yet");
  document.getElementById("now").textContent = `Showing ${label(key)}: ${about(builds[key])}.`;

  for (const k of Object.keys(builds).filter((k) => k !== "release").sort()) {
    const a = document.createElement("a");
    a.href = "/__preview?b=" + k.slice(7);
    a.textContent = k.slice(7);
    const li = document.createElement("li");
    li.append(a, `: ${about(builds[k])}`);
    document.getElementById("list").append(li);
  }

  // Drops the preview before leaving, so the link means regular dev even from a preview
  document.getElementById("go").addEventListener("click", () => { document.cookie = "n1preview=; Max-Age=0; Path=/; Secure; SameSite=Lax"; });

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
