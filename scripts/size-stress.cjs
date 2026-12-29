// scripts/size-stress.cjs - Opens the landing, the Knowledge Center and the blog at extreme Controls and Content sizes (50/150, 150/50, 50/50, 150/150)
// on a phone and two desktops, under Sentinel and Matrix. Fails when a combination scrolls sideways or pushes an element (outside a row that scrolls sideways) past the right edge that the
// 100/100 look does not, when a script throws, or when the bar (logo, mode switch, menu button) moves between content 50 and 150.
// Usage: node scripts/size-stress.cjs [built-site-dir]   (NODE_PATH must reach playwright)
const { chromium } = require("playwright"); const http=require("http"),fs=require("fs"),path=require("path");
const dir=process.argv[2]||".dev-build/site"; const pages=(process.argv[3]||"/,/knowledge/,/blog/").split(",");
const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".svg":"image/svg+xml",".json":"application/json",".woff2":"font/woff2",".png":"image/png"};
const srv=http.createServer((q,r)=>{let f=path.join(dir,decodeURIComponent(q.url.split("?")[0]));if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,"index.html");if(!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{"content-type":mime[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r)}).listen(0,"127.0.0.1",async()=>{
 const base="http://127.0.0.1:"+srv.address().port; const b=await chromium.launch(); const out=[];
 const combos=[[50,150],[150,50],[50,50],[150,150],[100,100]];
 for (const [w,h,touch] of [[375,812,true],[1440,900,false],[1920,1080,false]]) for (const [ctl,con] of combos) for (const url of pages) for (const theme of ["sentinel","matrix"]) {
  const c=await b.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,reducedMotion:"reduce"});
  await c.addCookies([{name:"n1_look",value:`${theme}.dark.${String(ctl).padStart(3,"0")}.f${con===100?"":".c"+String(con).padStart(3,"0")}`,url:base}]);
  const p=await c.newPage(); const errs=[]; p.on("pageerror",e=>errs.push(String(e).slice(0,80)));
  await p.goto(base+url); await p.waitForLoadState("load"); await p.waitForTimeout(900);
  const r=await p.evaluate(()=>{const d=document.documentElement; const vw=d.clientWidth; const bad=[];
   for(const e of document.querySelectorAll("main *, header *")){const cs=getComputedStyle(e); if(cs.position==="fixed"||cs.display==="none"||cs.visibility==="hidden")continue; const b=e.getBoundingClientRect(); if(b.width&&b.right>vw+1&&!e.closest("[hidden],canvas,svg,.sr-only,.hero-bg,.cases,.shots")){bad.push((e.className&&e.className.baseVal===undefined?e.tagName+"."+String(e.className).slice(0,24):e.tagName))} if(bad.length>5)break}
   const R=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)]};
   return {over:d.scrollWidth-vw, bad:[...new Set(bad)].slice(0,5), logo:R(".n1-logo"), sw:R(".theme-sw"), mb:R(".menu-btn"), k:getComputedStyle(d).getPropertyValue("--content-user").trim(), cu:getComputedStyle(d).getPropertyValue("--ctl-user").trim()}});
  out.push({w,ctl,con,url,theme,...r,errs}); await c.close(); }
 await b.close();
 const ref={}; for(const o of out) if(o.ctl===100&&o.con===100) ref[[o.w,o.url,o.theme].join("|")]=new Set(o.bad);
 const fresh=out.filter(o=>o.over>0||o.errs.length||o.bad.some(x=>!(ref[[o.w,o.url,o.theme].join("|")]||new Set()).has(x)));
 console.log("size-stress:",out.length,"runs,",fresh.length,"new problems");
 for(const o of fresh.slice(0,40)) console.log(" ",o.w,o.ctl+"/"+o.con,o.url,o.theme,"over",o.over,o.bad.join(","),o.errs.join(";"));
 const key=o=>[o.w,o.ctl,o.url,o.theme].join("|"); const m={}; for(const o of out){(m[key(o)] ||= {})[o.con]=o}
 let moved=0; for(const k in m){const a=m[k][50],z=m[k][150]; if(a&&z&&JSON.stringify([a.logo,a.sw,a.mb])!==JSON.stringify([z.logo,z.sw,z.mb])){moved++; console.log(" bar moves",k)}}
 srv.close(); process.exit(fresh.length||moved?1:0);
});
