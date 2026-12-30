// src/app/public/js/report-bug.js - The report-a-bug page (/report-bug/): where it broke, what happened, optional
// screenshots and email. The form itself is js/report-form.js, shared with the feedback page; this adds the
// screenshots, each sent after the report to the route the answer names.

import { post, reportForm } from "/js/report-form.js";

const form = document.getElementById("rb-form");
if (form) {
  const list = document.getElementById("rb-list");
  const shots = form.querySelector(".rb-shots");
  const fileInput = document.getElementById("rb-file");

  // The caps the API holds (1NEON's routes/bug.ts): at most this many screenshots, this many bytes each
  const MAX_IMAGES = 3;
  const MAX_BYTES = 3 * 1024 * 1024;
  const WAIT_IMAGE = 40000;
  // The screenshots chosen so far, in order
  let picked = [];

  const { fieldError } = reportForm(form, {
    name: "bug",
    selects: { where: "Pick where it happened." },
    empty: "Say what happened.",
    more: () => ({ images: picked.length }),
    after: sendScreenshots,
    cleared: () => { picked = []; drawList(); },
  });

  // ---- Screenshots ----
  // The first bytes say what a file is, so a renamed file or a wrong type is caught here, and again by the API
  async function kindOf(file) {
    const b = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
    return "";
  }
  const size = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  // Redraws the picked screenshots (preview, name, size, Remove) and marks the picker full at the limit
  function drawList() {
    list.replaceChildren(...picked.map((p, i) => {
      const li = document.createElement("li");
      const img = document.createElement("img");
      img.alt = "";
      img.src = p.preview;
      const name = document.createElement("span");
      name.className = "rb-name"; name.textContent = p.file.name;
      const sz = document.createElement("span");
      sz.className = "rb-size"; sz.textContent = size(p.file.size);
      const rm = document.createElement("button");
      rm.type = "button"; rm.textContent = "Remove"; rm.setAttribute("aria-label", `Remove ${p.file.name}`);
      rm.addEventListener("click", () => { picked.splice(i, 1); drawList(); fileInput.focus(); });
      li.append(img, name, sz, rm);
      return li;
    }));
    shots.toggleAttribute("data-full", picked.length >= MAX_IMAGES);
  }
  // A preview as a data: URL, the one image source the page's policy allows besides the site itself
  const preview = (file) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(""); r.readAsDataURL(file); });

  fileInput.addEventListener("change", async () => {
    const files = [...fileInput.files];
    fileInput.value = "";
    const notes = [];
    fieldError(fileInput, "");
    for (const file of files) {
      if (picked.length >= MAX_IMAGES) { notes.push(`Up to ${MAX_IMAGES} screenshots, so the rest weren't added.`); break; }
      if (file.size > MAX_BYTES) { notes.push(`${file.name} is ${size(file.size)}, over the ${MAX_BYTES / 1024 / 1024} MB limit, so it wasn't added.`); continue; }
      const type = await kindOf(file);
      if (!type) { notes.push(`${file.name} isn't a PNG or JPEG, so it wasn't added.`); continue; }
      picked.push({ file, type, preview: await preview(file) });
    }
    drawList();
    fieldError(fileInput, notes.join(" "));
  });

  // They follow the report one at a time; one that fails is named at the end, not retried silently
  async function sendScreenshots(answer, status) {
    const failed = [];
    for (let i = 0; i < picked.length; i++) {
      status.textContent = `Sending screenshot ${i + 1} of ${picked.length}…`;
      try {
        const r = await post(`/1NEON/api/bug/${answer.ref}/${answer.token}/image`, {
          headers: { "content-type": picked[i].type, "x-1neon": "1" },
          body: picked[i].file,
        }, WAIT_IMAGE);
        if (!r.ok) failed.push(picked[i].file.name);
      } catch { failed.push(picked[i].file.name); }
    }

    const note = document.getElementById("rb-done-note");
    note.replaceChildren();
    if (failed.length) {
      note.append(`${failed.length === 1 ? "A screenshot" : "Some screenshots"} didn't upload (${failed.join(", ")}). Email ${failed.length === 1 ? "it" : "them"} to `);
      const a = document.createElement("a");
      a.href = `mailto:hello@neon1.tech?subject=${encodeURIComponent(answer.ref)}`; a.textContent = "hello@neon1.tech";
      note.append(a, " with the reference.");
    } else {
      note.append("Quote it if you write to ");
      const a = document.createElement("a");
      a.href = "mailto:hello@neon1.tech"; a.textContent = "hello@neon1.tech";
      note.append(a, ".");
    }
  }
}
