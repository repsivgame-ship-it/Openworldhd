import fs from 'node:fs/promises';
const dir='game-site/assets/city';await fs.mkdir(dir,{recursive:true});
const headers={'User-Agent':'Mozilla/5.0 OpenWorldHD asset importer'};
async function get(url){const r=await fetch(url,{headers,signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error('HTTP '+r.status);return Buffer.from(await r.arrayBuffer());}
const models=[
 ['office','glass-office-building','building'],['commercial','modern-commercial-building','building'],['corner','city-block-corner-building','building'],['deco','art-deco-apartment-building','building'],['tower','modern-office-skyscraper','tower'],['cafe','corner-cafe-building','shop'],['apartments','realistic-city-building','building'],
 ['bungalow','modern-bungalow-house','home'],['ranch','ranch-style-house','home'],['villa','mediterranean-villa','home'],['family','suburban-family-house','home'],['florida','florida-stucco-house','home'],['grocery','corner-grocery-store','shop'],['diner','fast-food-restaurant','shop'],['retail','small-retail-shop-building','shop'],
 ['hotel','modern-hotel-building','building'],['hospital','modern-hospital-building','building'],['school','school-building','building'],['library','public-library-building','building'],['brick','brick-apartment-building','building'],['store','convenience-store','shop'],['gas','gas-station','shop'],['warehouse','industrial-warehouse','building'],
 ['sedan','silver-sedan-car','car'],['suv','compact-suv','car'],['palm','palm-tree','tree'],['tree','oak-tree','tree'],['bench','park-bench','prop'],['busstop','bus-stop-shelter','prop'],['lamp','street-lamp','prop'],['person','casual-man','person']
];
const done=[];
async function download([id,slug,kind]){
 try{
 const source='https://mint.gg/free-3d-models/'+slug;
 const html=(await get(source)).toString().replaceAll('&amp;','&').replaceAll('\\/','/').replaceAll('\\"','"');
 if(!/CC0|Creative Commons Zero/i.test(html))throw Error('license not found');
 const direct=[...html.matchAll(/<model-viewer[^>]*\bsrc=["'](https:\/\/cdn\.mint\.gg\/owned-artifacts\/[a-f0-9]+)["']/gi)].map(m=>m[1]);
 const all=[...new Set([...direct,...(html.match(/https:\/\/cdn\.mint\.gg\/owned-artifacts\/[a-f0-9]{64}/g)||[])])];
 for(const url of all.slice(0,12)){try{const b=await get(url);if(b.length>15e6||b.subarray(0,4).toString()!=='glTF')continue;await fs.writeFile(dir+'/'+id+'.glb',b);done.push({id,kind,source,license:'CC0 as listed by provider',file:id+'.glb',bytes:b.length});console.log('GAME_ASSET',id,b.length);return;}catch{}}
 throw Error('GLB unavailable');
 }catch(e){console.log('GAME_ASSET_SKIP',id,e.message);}
}
for(let i=0;i<models.length;i+=6)await Promise.all(models.slice(i,i+6).map(download));
if(done.filter(m=>['building','tower','shop','home'].includes(m.kind)).length<6)throw Error('too few distinct buildings');
async function material(id,slug){
 const m=JSON.parse((await get('https://api.polyhaven.com/files/'+slug)).toString());
 for(const [suffix,channel,res] of [['diff','diff','2k'],['nor','nor_gl','1k'],['rough','rough','1k']]){
 try{const entry=m[Object.keys(m).find(k=>k.toLowerCase()===channel)]?.[res]?.jpg;const url=entry?.url||('https://dl.polyhaven.org/file/ph-assets/Textures/jpg/'+res+'/'+slug+'/'+slug+'_'+channel+'_'+res+'.jpg');const b=await get(url);if(b[0]!==255||b[1]!==216)throw Error('not jpg');await fs.writeFile(dir+'/'+id+'-'+suffix+'.jpg',b);console.log('GAME_MATERIAL',id,suffix,b.length)}catch(e){console.warn('GAME_MATERIAL_SKIP',id,suffix,e.message);if(suffix==='diff')throw e;}
 }
}
await Promise.all([material('road','asphalt_02'),material('walk','concrete_pavement_02'),material('grass','leafy_grass')]);
try{const m=JSON.parse((await get('https://api.polyhaven.com/files/kloofendal_48d_partly_cloudy_puresky')).toString());await fs.writeFile(dir+'/sky.hdr',await get(m.hdri['2k'].hdr.url));}catch(e){console.log('HDR_SKIP',e.message)}
await fs.writeFile(dir+'/manifest.json',JSON.stringify(done.sort((a,b)=>a.id.localeCompare(b.id)),null,2));
