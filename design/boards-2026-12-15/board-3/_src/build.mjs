// Inlines shared CSS/JS and shells into one self-contained HTML file per screen.
// Run: node _src/build.mjs   (from the board folder)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = dirname(fileURLToPath(import.meta.url));
const OUT = join(SRC, '..');
const css = readFileSync(join(SRC, 'shared.css'), 'utf8');
const js = readFileSync(join(SRC, 'shared.js'), 'utf8');

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
export const pow = n => '10' + String(n).split('').map(c => SUP[c]).join('') + ' m';

const SCALES = [
  { exp: 21, name: 'Overview', short: 'Overview', desc: 'Every service and the work, at once', href: 'home.html' },
  { exp: 7, name: 'Cloud and AI engineering', short: 'Cloud and AI', desc: 'Regions, pipelines, and models', href: 'home.html#cloud' },
  { exp: 3, name: 'Networks and connected systems', short: 'Networks', desc: 'Buildings, devices, and the links between them', href: 'home.html#networks' },
  { exp: 0, name: 'Workflow automation', short: 'Workflows', desc: 'The people and systems that move an order', href: 'workflow-automation.html' },
  { exp: -6, name: 'Security readiness', short: 'Security', desc: 'Keys, settings, and the evidence behind them', href: 'home.html#security' },
];

const icons = {
  sun: '<svg class="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg class="i-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 8h16M4 16h16"/></svg>',
};

const headBoot = `<script>(function(){var r=document.documentElement,p=new URLSearchParams(location.search).get('theme');try{p=p||localStorage.getItem('n1-theme')}catch(e){}if(p==='light'||p==='dark')r.dataset.theme=p})();</script>`;

function rail(exp) {
  const pos = e => ((21 - e) / 27 * 100).toFixed(2) + '%';
  let minor = '';
  for (let e = 20; e > -6; e--) if (!SCALES.some(s => s.exp === e)) minor += `<span class="minor" style="top:${pos(e)}" aria-hidden="true"></span>`;
  const links = SCALES.map(s => `<a href="${s.href}" data-exp="${s.exp}" style="top:${pos(s.exp)}"${s.exp === exp ? ' aria-current="page"' : ''}><span class="tick" aria-hidden="true"></span><span><span class="exp">${pow(s.exp)}</span>${s.short}</span></a>`).join('');
  return `<nav class="rail" aria-label="Scale">${minor}${links}</nav>`;
}

function menu(exp) {
  const panes = SCALES.map((s, i) => `<a class="pane" style="--i:${i}" href="${s.href}" data-exp="${s.exp}"${s.exp === exp ? ' aria-current="page"' : ''}><span class="exp">${pow(s.exp)}</span><span><span class="pname">${s.name}</span><span class="pdesc">${s.desc}</span></span></a>`).join('');
  return `<div class="menu" id="menu" inert aria-hidden="true" role="dialog" aria-modal="true" aria-label="Menu">
  <div class="menu-scrim" data-menu-close></div>
  <div class="menu-inner">
    <div class="menu-top"><span class="eyebrow" style="margin:0">Largest to smallest</span><button class="btn" type="button" data-menu-close>Close</button></div>
    ${panes}
    <div class="pane-row"><a class="pane" style="--i:5" href="home.html#work" data-exp="21"><span class="pname">Work</span></a><a class="pane" style="--i:5" href="kc-security-readiness.html" data-exp="-6"><span class="pname">Knowledge Center</span></a></div>
    <div class="pane-row"><a class="pane" style="--i:6" href="home.html#contact" data-exp="21"><span class="pname">Contact</span></a><a class="pane" style="--i:6" href="1neon-project.html"><span class="pname">Sign in to 1NEON</span></a></div>
  </div>
</div>`;
}

function header(exp, label) {
  return `<header class="site-head">
  <a class="brand" href="home.html" data-exp="21" aria-label="neon1 home">neon1</a>
  <span class="readout" aria-label="Current scale ${pow(exp)}, ${label}"><b>${pow(exp)}</b><span class="rname">${label}</span></span>
  <div class="head-end">
    <button class="btn icon-btn" type="button" data-sound aria-pressed="false" aria-label="Ambient sound">${icons.sound}<span class="sound-label">Sound off</span></button>
    <button class="btn icon-btn" type="button" data-theme-toggle aria-label="Switch theme">${icons.sun}${icons.moon}</button>
    <a class="btn head-link" href="1neon-project.html">1NEON</a>
    <button class="btn" type="button" data-menu-open aria-expanded="false" aria-controls="menu">${icons.menu}<span>Menu</span></button>
  </div>
</header>`;
}

const footer = `<footer class="site-foot"><div class="wrap">
  <span>© 2026 neon1 LLC · Albany, NY</span>
  <nav aria-label="Footer"><a href="home.html#contact">Contact</a><a href="kc-security-readiness.html">Knowledge Center</a><a href="#">Privacy</a><a href="#">Accessibility</a><a class="out" href="https://github.com/neon1llc" target="_blank" rel="noopener">GitHub</a></nav>
</div></footer>`;

function page(meta, body, pageCss) {
  const isApp = meta.shell === 'app';
  const chrome = isApp ? body : `<a class="skip" href="#main">Skip to content</a>
${header(meta.exp, meta.label)}
${rail(meta.exp)}
<div class="page"><main id="main">${body}</main>
${footer}</div>
${menu(meta.exp)}`;
  return `<!doctype html>
<html lang="en" data-scene="${meta.scene}" data-exp="${meta.exp}"${meta.quiet ? ' data-quiet="true"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>${meta.title}</title>
${headBoot}
<style>${css}
${pageCss || ''}</style>
</head>
<body${meta.bodyClass ? ` class="${meta.bodyClass}"` : ''}>
<canvas id="scene" aria-hidden="true"></canvas>
${chrome}
<script>${js}</script>
${meta.pageJs ? `<script>${meta.pageJs}</script>` : ''}
</body>
</html>
`;
}

for (const f of readdirSync(join(SRC, 'pages')).filter(f => f.endsWith('.html'))) {
  const raw = readFileSync(join(SRC, 'pages', f), 'utf8');
  const m = raw.match(/^<!--(\{[\s\S]*?\})-->\n/);
  const meta = JSON.parse(m[1]);
  let rest = raw.slice(m[0].length);
  let pageCss = '', pageJs = '';
  rest = rest.replace(/<style>([\s\S]*?)<\/style>/, (_, c) => { pageCss = c; return ''; });
  rest = rest.replace(/<script>([\s\S]*?)<\/script>\s*$/, (_, c) => { pageJs = c; return ''; });
  meta.pageJs = pageJs;
  rest = rest.replace(/\{\{pow:(-?\d+)\}\}/g, (_, n) => pow(+n));
  writeFileSync(join(OUT, f), page(meta, rest, pageCss));
  console.log('built', f);
}
