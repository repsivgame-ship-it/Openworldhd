import {chromium} from 'playwright';
import fs from 'node:fs/promises';
const out='district-results';await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1280,height:800},acceptDownloads:true});
const errors=[];page.on('pageerror',e=>errors.push(String(e)));
try{
 await page.goto('http://127.0.0.1:8080/Openworldhd/district/',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.district||document.querySelector('#loading')?.textContent.includes('fehlgeschlagen'),null,{timeout:180000});
 if(!await page.evaluate(()=>!!window.district))throw Error(await page.locator('#loading').textContent());
 const report=await page.evaluate(()=>{let d=window.district;d.stop();d.renderer.setPixelRatio(1);d.renderer.setSize(1280,800);let triangles=0,meshes=0;d.city.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3}});return {buildings:d.boxes.length,assets:d.assets,meshes,triangles};});
 if(report.buildings<12)throw Error('Insufficient buildings');
 for(const [name,eye,target] of [['01-main-street',[3,1.72,31],[0,2.1,-40]],['02-crossing',[-5,1.72,8],[42,4,-21]],['03-overview',[112,90,110],[0,15,0]],['04-sidewalk',[10.6,1.9,-12],[14,3,-55]]]){
   const b=await page.evaluate(({eye,target})=>{let d=window.district;d.setCamera(eye,target);return d.renderer.domElement.toDataURL('image/jpeg',.84).split(',')[1]},{eye,target});
   await fs.writeFile(out+'/'+name+'.jpg',Buffer.from(b,'base64'));
   const small=await page.evaluate(()=>{let d=window.district,c=document.createElement('canvas');c.width=640;c.height=400;c.getContext('2d').drawImage(d.renderer.domElement,0,0,640,400);return c.toDataURL('image/jpeg',.65).split(',')[1]});
   for(let i=0;i<small.length;i+=2000)console.log('DISTRICT_IMAGE '+name+' '+small.slice(i,i+2000));
 }
 console.log('DISTRICT_METRICS '+JSON.stringify(report));await fs.writeFile(out+'/metrics.json',JSON.stringify(report,null,2));
 const dl=page.waitForEvent('download',{timeout:180000});await page.locator('#export').click();await (await dl).saveAs(out+'/bay-district.glb');
 const glb=await fs.readFile(out+'/bay-district.glb');if(glb.toString('ascii',0,4)!=='glTF')throw Error('Bad GLB');
 report.glbBytes=glb.length;console.log('DISTRICT_METRICS '+JSON.stringify(report));await fs.writeFile(out+'/metrics.json',JSON.stringify(report,null,2));
}finally{await fs.writeFile(out+'/errors.txt',errors.join('\n'));await browser.close();}
