const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--ignore-gpu-blocklist']});
const pg=await b.newPage({viewport:{width:960,height:600}});
pg.on('pageerror',e=>console.log('ERR',e.message));pg.on('console',m=>{if(!/AudioContext/.test(m.text()))console.log('C',m.text().slice(0,200))});
await pg.addInitScript(()=>{localStorage.setItem('neon1.style','matrix');localStorage.setItem('neon1.mode','dark');localStorage.setItem('neon1.theme.shared','1')});
await pg.goto('http://127.0.0.1:8797/?rabbit=p0.97');
for(let i=0;i<9;i++){await pg.waitForTimeout(10000);const s=await pg.evaluate(()=>[!!window.__s,document.getElementById('whiteRabbit').dataset.progress,document.getElementById('whiteRabbit').dataset.state]);console.log(i,s.join(' '));if(s[0]&&+s[1]>0.95)break;}
await pg.waitForTimeout(8000);
const out=await pg.evaluate(()=>{const {scene,camera}=window.__s;const meshes=[];const geos={},maps={};
const arr=a=>a?Array.from({length:a.count*a.itemSize},(_,i)=>+a.array[i].toFixed?.(4)):null;
const get=a=>{if(!a)return null;const r=[];const f=[(x)=>a.getX(x),(x)=>a.getY(x),(x)=>a.getZ(x),(x)=>a.getW(x)];for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++)r.push(Math.round(f[k](i)*1e4)/1e4);return r};
scene.updateMatrixWorld(true);
scene.traverse(o=>{if(!o.isMesh)return;let v=o,vis=true;while(v){vis=vis&&v.visible;v=v.parent}
const g=o.geometry,m=Array.isArray(o.material)?o.material[0]:o.material;
if(!geos[g.uuid]){const at={};for(const k in g.attributes)at[k]={n:g.attributes[k].itemSize,d:get(g.attributes[k])};geos[g.uuid]={at,index:g.index?Array.from(g.index.array):null,count:g.instanceCount}}
let map=null;const t=m.map||(m.uniforms&&m.uniforms.uMap&&m.uniforms.uMap.value);
if(t&&t.image){map=t.uuid;if(!maps[map]){try{const c=document.createElement('canvas');c.width=t.image.width;c.height=t.image.height;c.getContext('2d').drawImage(t.image,0,0);maps[map]={url:c.toDataURL(),flip:t.flipY}}catch(e){map=null}}}
const ex={};if(g.attributes.aBase)ex.bill=1;meshes.push({at:o.userData.at||o.parent?.userData.at||[],vis,geo:g.uuid,matrix:o.matrixWorld.elements,inst:o.isInstancedMesh?Array.from(o.instanceMatrix.array.slice(0,o.count*16)):null,icol:o.instanceColor?Array.from(o.instanceColor.array.slice(0,o.count*3)):null,
mat:{type:m.type,color:m.color?m.color.toArray():null,emissive:m.emissive?m.emissive.toArray():null,rough:m.roughness,metal:m.metalness,opacity:m.opacity,transparent:m.transparent,vc:m.vertexColors,map,u:m.uniforms?Object.fromEntries(Object.entries(m.uniforms).filter(([k,v])=>v.value&&v.value.isColor).map(([k,v])=>[k,v.value.toArray()])):null}})});
return {meshes,geos,maps,cam:{matrix:camera.matrixWorld.elements,fov:camera.fov,aspect:camera.aspect}}});
const g=await pg.evaluate(async()=>{const {scene,camera,renderer,T}=window.__s;let gm;scene.traverse(o=>{if(o.isMesh&&(o.userData.at||[])[1]==='world:471')gm=o});
const x0=-34,x1=-2,z0=-22,z1=22,W=2048,H=Math.round(W*(z1-z0)/(x1-x0));
const cam=new T.PerspectiveCamera(40,1,.1,100);cam.position.set((x0+x1)/2,11,(z0+z1)/2);cam.up.set(0,0,-1);cam.lookAt((x0+x1)/2,-4.3,(z0+z1)/2);cam.updateMatrixWorld();
cam.updateProjectionMatrix=()=>{};cam.projectionMatrix.makeOrthographic(-(x1-x0)/2,(x1-x0)/2,(z1-z0)/2,-(z1-z0)/2,.1,100);cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
const vis=[];scene.traverse(o=>{if((o.isMesh||o.isSprite||o.isPoints||o.isLine)&&o!==gm){vis.push([o,o.visible]);o.visible=false}});
const u=gm.material.uniforms;for(const k in u){const v=u[k].value;if(Array.isArray(v)&&v[0]&&v[0].isVector3)v.forEach(p=>p.set(999,999,0))}
const old=renderer.getPixelRatio(),sz=renderer.getSize({set(a,b){this.x=a;this.y=b;return this}});
renderer.setPixelRatio(1);renderer.setSize(W,H,false);renderer.setRenderTarget(null);renderer.setScissorTest(false);renderer.setViewport(0,0,W,H);renderer.clear();renderer.render(scene,cam);const url=renderer.domElement.toDataURL();
vis.forEach(([o,v])=>o.visible=v);return {url,x0,x1,z0,z1,u:Object.keys(u)}});
require('fs').writeFileSync('ground.png',Buffer.from(g.url.split(',')[1],'base64'));console.log('ground',g.u.join());
require('fs').writeFileSync('scene.json',JSON.stringify(out));console.log('meshes',out.meshes.length,JSON.stringify(out.cam));await b.close()})();
