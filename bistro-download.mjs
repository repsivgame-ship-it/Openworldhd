import fs from 'node:fs/promises';
import path from 'node:path';
const root='bistro-site/assets',base='https://raw.githubusercontent.com/qian-o/GLTF-Assets/main/Bistro/',media='https://media.githubusercontent.com/media/qian-o/GLTF-Assets/main/Bistro/';
await fs.mkdir(root,{recursive:true});
async function fetchFile(uri){
 if(uri.startsWith('data:'))return;
 const dest=path.join(root,decodeURIComponent(uri));if(!path.resolve(dest).startsWith(path.resolve(root)+path.sep))throw Error('bad uri');
 let err;
 for(const prefix of [base,media])try{
  const r=await fetch(new URL(uri,prefix),{signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('HTTP '+r.status);
  const bytes=Buffer.from(await r.arrayBuffer());
  if(bytes.subarray(0,40).toString().startsWith('version https://git-lfs'))throw Error('LFS pointer');
  await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,bytes);return bytes.length;
 }catch(e){err=e;}
 throw Error(uri+': '+err);
}
await fetchFile('BistroExterior.gltf');
const doc=JSON.parse(await fs.readFile(root+'/BistroExterior.gltf','utf8'));
console.log('EXTENSIONS',doc.extensionsUsed);
const uris=[...new Set([...doc.buffers,...doc.images].map(x=>x.uri).filter(Boolean))];
let bytes=0;
for(let i=0;i<uris.length;i+=10){const sizes=await Promise.all(uris.slice(i,i+10).map(fetchFile));bytes+=sizes.reduce((a,b)=>a+(b||0),0);}
await fetchFile('LICENSE.txt');
console.log('BISTRO_DOWNLOADED',uris.length,bytes);
