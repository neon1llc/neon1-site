// Playwright viewport captures for the First Light board.
// Usage: node capture.cjs [screen ...]


const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const screens = process.argv.slice(2);
if (!screens.length) screens.push('home','workflow','project','admin','guide');
fs.mkdirSync('shots',{recursive:true});

// Keep one page open for macOS single-process Chromium
async function capture(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error=>errors.push(error.message));
  page.on('request', req=>{if (req.url().startsWith('http')) errors.push(req.url())});
  for (const screen of screens) {
    for (const [device,width,height] of [['desktop',1440,900],['phone',390,844]]) {
      await page.setViewportSize({width,height});
      await page.goto(pathToFileURL(screen+'.html').href);
      await page.evaluate(async ()=>{
        await document.fonts.ready;
        await Promise.all(document.getAnimations().map(a=>a.finished));
      });
      await page.waitForTimeout(350);
      const path='shots/'+screen+'-'+device+'.png';
      await page.screenshot({path});
      const dimensions=fs.readFileSync(path);
      assert.equal(dimensions.readUInt32BE(16),width);
      assert.equal(dimensions.readUInt32BE(20),height);

      // Report offscreen content and undersized controls
      const check=await page.evaluate(()=>({
        width:document.documentElement.scrollWidth,
        small:[...document.querySelectorAll('button,a,summary,input')].filter(e=>e.offsetWidth && (e.offsetHeight<44||e.offsetWidth<44)).map(e=>e.innerText||e.title)
      }));
      console.log(path,check);
    }
  }
  assert.deepEqual(errors,[]);
}
chromium.launch({args:['--single-process','--in-process-gpu','--disable-gpu','--no-zygote']}).then(async browser=>{
  try {await capture(browser)} finally {await browser.close()}
});
