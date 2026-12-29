// Copied from neon1-verify web/piece.js; change it there and copy it here.
// web/piece.js - The puzzle face "piece": fit the right one of three into the gap, by dragging it,
// tapping it then the gap, or with the keyboard. No reason is given, and it opens over the page, so what
// was typed stays. Its styles are in check.css.

// The address the site's forms already show
const EMAIL = "hello@neon1.tech";
const S = 56, EDGE = { 1: "knob", "-1": "notch", 0: "flat" }, SIDE = ["top", "right", "bottom", "left"];
const describe = (code) => code.map((v, i) => `${EDGE[v]} ${SIDE[i]}`).join(", ");

function outline(code) {
  const p = new Path2D(), h = S / 2, corners = [[-h, -h], [h, -h], [h, h], [-h, h]];
  p.moveTo(-h, -h);
  code.forEach((v, i) => {
    const [x0, y0] = corners[i], [x1, y1] = corners[(i + 1) % 4], tx = (x1 - x0) / S, ty = (y1 - y0) / S;
    const q = (along, out) => [x0 + tx * along * S + ty * out * S * v, y0 + ty * along * S - tx * out * S * v];
    if (v) { p.lineTo(...q(.38, 0)); p.bezierCurveTo(...q(.22, .3), ...q(.78, .3), ...q(.62, 0)); }
    p.lineTo(x1, y1);
  });
  p.closePath();
  return p;
}

function paint(button, code, hole) {
  const c = document.createElement("canvas"), r = devicePixelRatio || 1;
  c.width = c.height = 96 * r;
  button.append(c);
  const g = c.getContext("2d"), css = (n) => getComputedStyle(button).getPropertyValue(n).trim();
  g.scale(r, r); g.translate(48, 48);
  const p = outline(code);
  if (hole) { g.fillStyle = css("--line"); g.fill(p); g.setLineDash([5, 4]); g.strokeStyle = css("--muted"); g.lineWidth = 1.5; g.stroke(p); return; }
  g.fillStyle = css("--accent"); g.fill(p); g.strokeStyle = css("--text") || css("--ink"); g.lineWidth = 1.5; g.stroke(p);
}

/** Show the puzzle. Resolves with the chosen piece's index, or undefined if closed. With `byCode`, someone who can't
 * or won't do it can ask for an emailed code, which resolves "code"; writing to neon1 is the choice after that */
export function askPiece({ gap, pieces, at }, { byCode = false } = {}) {
  const dialog = document.createElement("dialog");
  dialog.className = "n1v";
  dialog.setAttribute("aria-label", "Quick check");
  dialog.innerHTML = `<header><span>Quick check</span><button type="button" class="n1close">Close</button></header><p>Put the right piece in the gap.</p><span class="n1sr" id="n1v-how">The gap has: ${describe(gap)}. Choose the matching piece and press Enter.</span><p class="n1sr" role="status"></p><div class="n1stage"></div>${byCode ? '<button type="button" class="n1alt">Email me a code instead</button>' : ""}<a class="n1mail" href="mailto:${EMAIL}">Email us instead</a>`;
  document.body.append(dialog);
  dialog.showModal();
  const stage = dialog.querySelector(".n1stage"), w = stage.clientWidth;
  const add = (x, y, label) => {
    const b = document.createElement("button");
    b.type = "button"; b.style.left = `${x}px`; b.style.top = `${y}px`; b.setAttribute("aria-label", label);
    stage.append(b);
    return b;
  };
  return new Promise((resolve) => {
    let chosen, selected;
    const done = (i) => { chosen = i; dialog.close(); };
    dialog.addEventListener("close", () => { dialog.remove(); resolve(chosen); });
    dialog.querySelector(".n1close").onclick = () => dialog.close();
    dialog.querySelector(".n1alt")?.addEventListener("click", () => done("code"));
    // `at` is 0 to 100 each way, so the gap isn't in one place
    const gx = 10 + (at[0] / 100) * (w - 116), gy = 8 + (at[1] / 100) * 70;
    const hole = add(gx, gy, `Gap: ${describe(gap)}`);
    paint(hole, gap, true);
    const said = dialog.querySelector('[role="status"]');
    hole.onclick = () => selected !== undefined && done(selected);
    pieces.forEach((code, i) => {
      const home = [((w - 2) * (i + .5)) / 3 - 48, 176];
      const b = add(...home, `Piece ${i + 1}: ${describe(code)}`);
      b.setAttribute("aria-describedby", "n1v-how");
      paint(b, code);
      const back = () => { b.style.left = `${home[0]}px`; b.style.top = `${home[1]}px`; };
      const select = () => {
        stage.querySelectorAll("[aria-pressed]").forEach((x) => { x.classList.remove("n1sel"); x.setAttribute("aria-pressed", "false"); });
        b.classList.add("n1sel"); b.setAttribute("aria-pressed", "true"); selected = i;
        said.textContent = `Piece ${i + 1} chosen. Now choose the gap.`;
      };
      b.setAttribute("aria-pressed", "false");
      // A screen reader activates with a click and no pointer: choose the piece, then the gap
      b.onclick = select;
      let drag;
      b.onpointerdown = (e) => { drag = { x: e.clientX - b.offsetLeft, y: e.clientY - b.offsetTop, sx: e.clientX, sy: e.clientY }; b.setPointerCapture(e.pointerId); select(); };
      b.onpointermove = (e) => { if (drag) { b.style.left = `${e.clientX - drag.x}px`; b.style.top = `${e.clientY - drag.y}px`; } };
      b.onpointerup = (e) => {
        if (!drag) return;
        const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6;
        drag = undefined;
        if (!moved) return;
        if (Math.hypot(b.offsetLeft - gx, b.offsetTop - gy) < 26) done(i); else back();
      };
      b.onpointercancel = () => { drag = undefined; back(); };
      b.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); done(i); } };
    });
  });
}
