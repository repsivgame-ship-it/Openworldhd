import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
const root='game-site/assets/professional', records=[];
await fs.mkdir(root,{recursive:true});
const slugs=['modular_urban_apartments_facade','modular_factory_facade','street_lamp_01','street_lamp_02','painted_wooden_bench','modular_chainlink_fence','concrete_road_barrier_02','modular_street_seating'];
async function get(url){const r=await fetch(url,{headers:{'User-Agent':'Westhafen research asset importer'},signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('HTTP '+r.status);return Buffer.from(await r.arrayBuffer());}
async function load(slug){
 try{
 const meta=JSON.parse(await get('https://api.polyhaven.com/files/'+slug)),entry=meta.gltf['1k'].gltf;
 const raw=await get(entry.url),doc=JSON.parse(raw),dir=path.join(root,slug);
 await fs.mkdir(dir,{recursive:true});
 let bytes=raw.length;const files=[];
 for(const a of [...(doc.buffers||[]),...(doc.images||[])]){
 const uri=a.uri;if(!uri||uri.startsWith('data:'))continue;
 const rel=decodeURIComponent(uri),dest=path.resolve(dir,rel);
 if(!dest.startsWith(path.resolve(dir)+path.sep))throw Error('unsafe dependency');
 const inc=entry.include||{},match=inc[uri]||inc[rel]||Object.entries(inc).find(([k])=>k.endsWith('/'+path.basename(rel)))?.[1];
 const data=await get(match?.url||new URL(uri,entry.url).href);
 if(a.byteLength&&data.length<a.byteLength)throw Error('truncated buffer');
 await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,data);bytes+=data.length;files.push({file:rel,bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});
 }
 await fs.writeFile(path.join(dir,'model.gltf'),raw);
 records.push({id:slug,file:slug+'/model.gltf',license:'CC0',source:'https://polyhaven.com/a/'+slug,bytes,meshes:doc.meshes?.length||0,files});
 console.log('PRO_MODEL_READY',slug,bytes,doc.meshes?.length);
 }catch(e){console.error('PRO_MODEL_FAILED',slug,e.message);}
}
for(let i=0;i<slugs.length;i+=3)await Promise.all(slugs.slice(i,i+3).map(load));
await fs.writeFile(root+'/manifest.json',JSON.stringify(records,null,2));
if(records.length<4)throw Error('Too few verified models');
