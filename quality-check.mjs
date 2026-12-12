import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const out='quality-results';await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
try{
 await page.goto(process.env.TEST_URL||'http://127.0.0.1:8080/Openworldhd/',{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>window.opengeoworld&&window.__ogwPreview,null,{timeout:60000});
 await page.evaluate(()=>{const a=window.opengeoworld; a.pick(25.7669,-80.1933,'Miami / Brickell');const r=document.getElementById('radius');r.value='200';r.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.locator('#next1').click();
 await page.waitForFunction(()=>!!window.opengeoworld.state.model&&!window.opengeoworld.state.busy,null,{timeout:180000});
 await page.waitForTimeout(1500);
 const report=await page.evaluate(()=>{
  const a=window.opengeoworld, p=window.__ogwPreview, m=a.state.model;
  const stats={...a.state.stats,meshes:0,triangles:0,materials:0,textures:0,groundMaterials:[],origin:m.userData.origin,radius:m.userData.radius_m};
  const mats=new Set(),tex=new Set();
  m.traverse(o=>{if(!o.isMesh||!o.visible)return;stats.meshes++;stats.triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;for(const mat of [].concat(o.material)){mats.add(mat);for(const k of ['map','normalMap','roughnessMap'])if(mat[k])tex.add(mat[k]);if(o.name==='terrain')stats.groundMaterials.push(mat.name);}});
  stats.materials=mats.size;stats.textures=tex.size;
  return stats;
 });
 if(report.count<1||report.triangles<100)throw Error('No usable city model generated');
 await fs.writeFile(out+'/metrics.json',JSON.stringify(report,null,2));
 await page.locator('#view canvas').screenshot({path:out+'/01-aerial.png'});
 await page.evaluate(()=>{const a=window.opengeoworld,p=window.__ogwPreview; const s=a.state.model.userData.spawn||{};const x=Array.isArray(s)?s[0]:s.x||0,z=Array.isArray(s)?s[2]:s.z||0,y=Array.isArray(s)?s[1]:s.y||0;p.controls.minDistance=.1;p.controls.maxPolarAngle=Math.PI;p.camera.position.set(x,y+.7,z);p.controls.target.set(x+25,y+.7,z-12);p.controls.update();});
 await page.waitForTimeout(750);await page.locator('#view canvas').screenshot({path:out+'/02-street.png'});
 await page.evaluate(()=>{const p=window.__ogwPreview,c=p.camera.position;p.controls.target.set(c.x-25,c.y,c.z+12);p.controls.update();});
 await page.waitForTimeout(750);await page.locator('#view canvas').screenshot({path:out+'/03-street-reverse.png'});
 const dl=page.waitForEvent('download',{timeout:120000});
 await page.evaluate(()=>{const b=document.getElementById('download');b.disabled=false;b.click();});
 const d=await dl;await d.saveAs(out+'/brickell-200m.glb');
 const glb=await fs.readFile(out+'/brickell-200m.glb');if(glb.toString('ascii',0,4)!=='glTF')throw Error('Invalid GLB');
 report.glbBytes=glb.length;await fs.writeFile(out+'/metrics.json',JSON.stringify(report,null,2));
 console.log('QUALITY_METRICS '+JSON.stringify(report));
 // Small actual preview for inspection in CI logs, not a promotional image.
 const jpg=await page.locator('#view canvas').screenshot({type:'jpeg',quality:45});
 const b64=jpg.toString('base64');for(let i=0;i<b64.length;i+=2000)console.log('QUALITY_IMAGE '+b64.slice(i,i+2000));
}finally{await fs.writeFile(out+'/browser-log.txt',errors.join('\n'));await browser.close();}
