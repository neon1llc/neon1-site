const {chromium}=require('playwright');
(async()=>{const PV=+process.argv[2];const b=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--ignore-gpu-blocklist']});
const pg=await b.newPage({viewport:{width:960,height:600}});
pg.on('pageerror',e=>console.log('ERR',e.message));pg.on('console',m=>{if(!/AudioContext/.test(m.text()))console.log('C',m.text().slice(0,200))});
await pg.addInitScript(()=>{localStorage.setItem('neon1.style','matrix');localStorage.setItem('neon1.mode','dark');localStorage.setItem('neon1.theme.shared','1')});
await pg.goto('http://127.0.0.1:8797/?rabbit=p'+PV+'');
for(let i=0;i<9;i++){await pg.waitForTimeout(10000);const s=await pg.evaluate(()=>[!!window.__s,document.getElementById('whiteRabbit').dataset.progress,document.getElementById('whiteRabbit').dataset.state]);console.log(i,s.join(' '));if(s[0]&&+s[1]>PV-0.02)break;}
await pg.waitForTimeout(8000);console.log('progress',await pg.evaluate(()=>document.getElementById('whiteRabbit').dataset.progress));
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
mat:{type:m.type,name:m.name,side:m.side,blend:m.blending,alphaTest:m.alphaTest,roughness:m.roughness,color:m.color?m.color.toArray():null,emissive:m.emissive?m.emissive.toArray():null,rough:m.roughness,metal:m.metalness,opacity:m.opacity,transparent:m.transparent,vc:m.vertexColors,map,u:m.uniforms?Object.fromEntries(Object.entries(m.uniforms).filter(([k,v])=>v.value&&v.value.isColor).map(([k,v])=>[k,v.value.toArray()])):null}})});
return {meshes,geos,maps,cam:{matrix:camera.matrixWorld.elements,fov:camera.fov,aspect:camera.aspect}}});
require('fs').writeFileSync('room.json',JSON.stringify(out));console.log('meshes',out.meshes.length,JSON.stringify(out.cam));await b.close()})();
