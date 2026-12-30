// js/blog-topics.js - The blog index's topic buttons: show one topic's posts, and keep the choice in the address so it can be shared.

const group = document.querySelector(".bl-topics"), said = document.getElementById("bl-said");
if (group) {
  const buttons = [...group.querySelectorAll("button")], days = [...document.querySelectorAll(".bl-day")];
  const show = (topic) => {
    const known = buttons.some((b) => b.dataset.topic === topic) ? topic : "";
    for (const b of buttons) b.setAttribute("aria-pressed", b.dataset.topic === known);
    for (const day of days) {
      const posts = [...day.querySelectorAll(".bl-post")];
      for (const p of posts) p.hidden = Boolean(known) && p.dataset.topic !== known;
      day.hidden = posts.every((p) => p.hidden);
    }
    return known;
  };
  group.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const topic = show(b.dataset.topic), url = new URL(location.href);
    if (topic) url.searchParams.set("topic", topic); else url.searchParams.delete("topic");
    history.replaceState(history.state, "", url);
    const n = document.querySelectorAll(".bl-post:not([hidden])").length;
    said.textContent = `${n} ${n === 1 ? "post" : "posts"}`;
  });
  show(new URLSearchParams(location.search).get("topic") ?? "");
  group.hidden = false;
}
