import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const out='quality-results';await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
try{
 await page.goto(process.env.TEST_URL||'http://127.0.0.1:8080/Openworldhd/',{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>window.opengeoworld&&window.__ogwPreview,null,{timeout:60000});
 await page.evaluate(()=>{const a=window.opengeoworld; a.state.picked={lat:25.7669,lon:-80.1933,label:'Miami / Brickell'};document.getElementById('radius').value='200';a.goStep(2);});
 await page.evaluate(()=>document.getElementById('build').click());
 await page.waitForFunction(()=>!!window.opengeoworld.state.model&&!window.opengeoworld.state.busy,null,{timeout:180000});
 await page.evaluate(()=>{const p=window.__ogwPreview;p.renderer.setAnimationLoop(null);p.renderer.setPixelRatio(1);p.renderer.setSize(1000,650);p.camera.aspect=1000/650;p.camera.updateProjectionMatrix();});
 async function capture(name){const raw=await page.evaluate(()=>{const p=window.__ogwPreview;p.focusShadows?.();p.renderer.render(p.scene,p.camera);return p.renderer.domElement.toDataURL('image/jpeg',.82).split(',')[1]});const b=Buffer.from(raw,'base64');if(b.length<3000)throw Error('Empty render');await fs.writeFile(out+'/'+name+'.jpg',b);const small=await page.evaluate(()=>{const p=window.__ogwPreview;p.focusShadows?.();p.renderer.render(p.scene,p.camera);const c=document.createElement('canvas');c.width=640;c.height=416;c.getContext('2d').drawImage(p.renderer.domElement,0,0,640,416);return c.toDataURL('image/jpeg',.65).split(',')[1]});for(let i=0;i<small.length;i+=2000)console.log('QUALITY_IMAGE '+name+' '+small.slice(i,i+2000));}

 const report=await page.evaluate(()=>{
  const a=window.opengeoworld, p=window.__ogwPreview, m=a.state.model;
  const stats={...a.state.stats,meshes:0,triangles:0,materials:0,textures:0,groundMaterials:[],streetProps:m.userData.streetProps||{},architectureBoxes:m.userData.architectureBoxes||0,origin:m.userData.origin,radius:m.userData.radius_m};
  const mats=new Set(),tex=new Set();
  m.traverse(o=>{if(!o.isMesh||!o.visible)return;stats.meshes++;stats.triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;for(const mat of [].concat(o.material)){mats.add(mat);for(const k of ['map','normalMap','roughnessMap'])if(mat[k])tex.add(mat[k]);if(o.name==='terrain')stats.groundMaterials.push(mat.name);}});
  stats.materials=mats.size;stats.textures=tex.size;
  return stats;
 });
 if(report.count<1||report.triangles<100)throw Error('No usable city model generated');
 await fs.writeFile(out+'/metrics.json',JSON.stringify(report,null,2));
 console.log('QUALITY_METRICS '+JSON.stringify(report));
 await capture('01-aerial');
 await page.evaluate(()=>{const a=window.opengeoworld,p=window.__ogwPreview; const s=a.state.model.userData.spawn||{};const x=Array.isArray(s)?s[0]:s.x||0,z=Array.isArray(s)?s[2]:s.z||0,y=Array.isArray(s)?s[1]:s.y||0;p.controls.minDistance=.1;p.controls.maxPolarAngle=Math.PI;p.camera.position.set(x,y+.7,z);p.controls.target.set(x+25,y+.7,z-12);p.controls.update();});
 await page.waitForTimeout(750);await capture('02-street');
 await page.evaluate(()=>{const p=window.__ogwPreview,c=p.camera.position;p.controls.target.set(c.x-25,c.y,c.z+12);p.controls.update();});
 await page.waitForTimeout(750);await capture('03-street-reverse');
 const dl=page.waitForEvent('download',{timeout:120000});
 await page.evaluate(()=>{const b=document.getElementById('download');b.disabled=false;b.click();});
 const d=await dl;await d.saveAs(out+'/brickell-200m.glb');
 const glb=await fs.readFile(out+'/brickell-200m.glb');if(glb.toString('ascii',0,4)!=='glTF')throw Error('Invalid GLB');
 report.glbBytes=glb.length;
 // Validate the actual exported binary scene (not the in-memory source model).
 if(process.env.TEST_URL===undefined){
  await fs.copyFile(out+'/brickell-200m.glb','www/Openworldhd/quality-model.glb');
  report.reimport=await page.evaluate(async()=>{
    const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
    const result=await new GLTFLoader().loadAsync('./quality-model.glb');
    let meshes=0,triangles=0,invalid=0;
    result.scene.traverse(o=>{if(!o.isMesh)return;meshes++;const p=o.geometry.getAttribute('position');triangles+=(o.geometry.index?.count||p.count)/3;for(let i=0;i<p.array.length;i++)if(!Number.isFinite(p.array[i]))invalid++;});
    if(!meshes||invalid)throw Error('Export failed roundtrip geometry validation');
    return {meshes,triangles,invalid};
  });
 }
 await fs.writeFile(out+'/metrics.json',JSON.stringify(report,null,2));
 console.log('QUALITY_METRICS '+JSON.stringify(report));
}finally{await fs.writeFile(out+'/browser-log.txt',errors.join('\n'));await browser.close();}
