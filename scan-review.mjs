import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
const out='scan-results',cache=out+'/downloaded-city';
await fs.mkdir(cache,{recursive:true});
const source='https://3d.craig.fr/datasets/Issoire/3dtiles/';
const base=path.resolve('node_modules/cesium/Build/Cesium');
let count=0,bytes=0;const inflight=new Map();
const server=http.createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/'){res.setHeader('content-type','text/html');return res.end(await fs.readFile('scan-preview.html'));}
 if(u.pathname.startsWith('/tiles/')){
 const rel=decodeURIComponent(u.pathname.slice(7));if(!rel||rel.split('/').includes('..'))throw Error('invalid path');
 const file=path.join(cache,rel);let p=inflight.get(rel);
 if(!p){p=(async()=>{try{return await fs.readFile(file)}catch{}if(bytes>250000000)throw Error('cache budget');const r=await fetch(new URL(rel,source),{signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error('remote '+r.status);const data=Buffer.from(await r.arrayBuffer());await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,data);count++;bytes+=data.length;return data;})();inflight.set(rel,p);}
 const b=await p;res.setHeader('content-type',rel.endsWith('.json')?'application/json':'application/octet-stream');return res.end(b);
 }
 const file=path.resolve(base,'.'+u.pathname);if(!file.startsWith(base+'/'))throw Error('invalid path');
 const mime={'.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.wasm':'application/wasm','.svg':'image/svg+xml'};
 res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(file));
 }catch(e){res.statusCode=404;res.end(String(e));}
});
await new Promise(r=>server.listen(8080,r));
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1280,height:800}});
page.on('pageerror',e=>console.log('PAGE_ERROR',String(e)));
try{
 await page.goto('http://127.0.0.1:8080/');
 await page.waitForFunction(()=>window.cityReady||window.cityError,null,{timeout:120000});
 if(await page.evaluate(()=>window.cityError))throw Error(await page.evaluate(()=>window.cityError));
 for(const [name,mode] of [['01-overview','overview'],['02-square','street'],['03-street-reverse','reverse']]){
  await page.evaluate(m=>window.setView(m),mode);
  await page.waitForFunction(()=>window.tiles?.tilesLoaded,null,{timeout:90000}).catch(()=>{});
  await page.waitForTimeout(3000);
  const stats=await page.evaluate(()=>({loaded:window.tiles.tilesLoaded,tiles:window.tiles.statistics?.numberOfTilesWithContentReady,ground:window.groundHeight}));
  console.log('SCAN_VIEW',name,JSON.stringify(stats));
  if(!stats.tiles)throw Error('No visible downloaded city tiles');
  await page.screenshot({path:out+'/'+name+'.png'});
 }
}finally{
 await fs.writeFile(out+'/metrics.json',JSON.stringify({source,downloadedFiles:count,downloadedBytes:bytes,license:'Licence Ouverte / CRAIG'},null,2));
 console.log('SCAN_DOWNLOAD',count,bytes);
 await browser.close();server.close();
}
