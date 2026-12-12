import * as THREE from 'three';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
const root = new URL('../assets/realism/', import.meta.url);
let assets = {}, pending;
const loader = new THREE.TextureLoader();
function texture(name, type='diff') {
  return loader.loadAsync(new URL(name+'-'+type+'.jpg',root).href).then(t=>{
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.colorSpace=type==='diff'?THREE.SRGBColorSpace:THREE.NoColorSpace;
    t.anisotropy=8;t.name=name+'-'+type;t.userData.mimeType='image/jpeg';
    return t;
  }).catch(()=>null);
}
export function loadRealMaterials(){
  return pending ??= Promise.all(['asphalt','pavement','parking','facade','grass'].map(async name=>{
    const [diff,nor,rough]=await Promise.all(['diff','nor','rough'].map(type=>texture(name,type)));
    if(diff)assets[name]={diff,nor,rough};
  }));
}
function tile(source, nx, ny, line=false, curb=false, normal=false){
  if(!source?.image)return null;
  const c=document.createElement('canvas');c.width=c.height=normal?1024:2048;
  const ctx=c.getContext('2d');
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)ctx.drawImage(source.image,x*c.width/nx,y*c.height/ny,c.width/nx,c.height/ny);
  if(line&&!normal){
    ctx.fillStyle='rgba(222,221,210,.88)';
    ctx.fillRect(0,1007,1024,34);
    // Worn paint: small breaks, no bright artificial glow.
    ctx.save();ctx.globalAlpha=.22;ctx.drawImage(source.image,0,1007,1024,34);ctx.restore();
  }
  if(curb&&!normal){
    ctx.fillStyle='#92918b';ctx.fillRect(0,1900,2048,148);
    ctx.strokeStyle='#686963';ctx.lineWidth=4;
    for(let i=0;i<2048;i+=512){ctx.beginPath();ctx.moveTo(i,1900);ctx.lineTo(i,2048);ctx.stroke();}
  }
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.colorSpace=normal?THREE.NoColorSpace:THREE.SRGBColorSpace;t.anisotropy=8;
  t.userData.mimeType='image/jpeg';t.name=source.name+'-street';
  return t;
}
export function upgradeRoadKit(kit){
  const configure=(m,key,nx,ny,line=false,curb=false)=>{
    const a=assets[key];if(!m||!a)return;
    const map=tile(a.diff,nx,ny,line,curb);
    if(!map)return;
    m.map?.dispose();m.map=map;m.color.set(0xffffff);m.roughness=.94;m.metalness=0;
    if(a.nor){m.normalMap?.dispose();m.normalMap=tile(a.nor,nx,ny,false,false,true);m.normalScale.set(.5,.5);}
    if(a.rough){m.roughnessMap=tile(a.rough,nx,ny,false,false,true);m.roughness=1;}
    m.needsUpdate=true;
  };
  configure(kit.road,'asphalt',2,3);
  configure(kit.roadLine,'asphalt',2,3,true);
  configure(kit.sidewalk,'pavement',1,1,false,true);
  configure(kit.paved,'parking',2,2);
  return kit;
}
export function refineScene(group){
  const materialSet=new Set();
  group.traverse(o=>{
    if(!o.isMesh)return;
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(!m||materialSet.has(m))continue;materialSet.add(m);
      if(/^wall-/.test(m.name||'')){
        // Keep window layouts, avoid exaggerated synthetic normal relief.
        if(m.normalMap)m.normalScale.set(.16,.16);
        m.roughness=Math.max(.44,Math.min(.92,m.roughness));
        m.metalness=Math.min(.12,m.metalness);
        if(m.map)m.map.anisotropy=8;
        if(!m.map && assets.facade?.diff){m.map=assets.facade.diff.clone();m.map.needsUpdate=true;m.needsUpdate=true;}
        if(!m.normalMap && assets.facade?.nor && !m.map){m.normalMap=assets.facade.nor.clone();m.normalMap.needsUpdate=true;m.normalScale.set(.12,.12);}
      }
    }
  });
  group.userData.realism='OpenWorld HD: Poly Haven road and pavement materials; generic building facades';
}

/** Use physical-scale, repeating ground textures instead of an aerial map. */
export function upgradeGround(mesh, size, isGreen) {
  const geo=mesh.geometry, pos=geo.getAttribute('position'), ind=geo.getIndex();
  if(!ind || !assets.pavement?.diff || !assets.grass?.diff)return;
  const make=(key,metres)=>{
    const a=assets[key];
    const tex=t=>{if(!t)return null;const c=t.clone();c.repeat.set(2*size/metres,2*size/metres);c.needsUpdate=true;return c;};
    const m=new THREE.MeshStandardMaterial({map:tex(a.diff),normalMap:tex(a.nor),roughnessMap:tex(a.rough),roughness:a.rough?1:.92,metalness:0});
    m.normalScale.set(.35,.35);m.name='ground-'+key;return m;
  };
  const hard=[],green=[];
  for(let i=0;i<ind.count;i+=3){
    const a=ind.getX(i),b=ind.getX(i+1),c=ind.getX(i+2);
    const x=(pos.getX(a)+pos.getX(b)+pos.getX(c))/3;
    const n=-(pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3;
    (isGreen(x,n)?green:hard).push(a,b,c);
  }
  geo.setIndex(hard.concat(green));geo.clearGroups();
  if(hard.length)geo.addGroup(0,hard.length,0);
  if(green.length)geo.addGroup(hard.length,green.length,1);
  mesh.material=[make('pavement',2.4),make('grass',2)];
}

let outdoorPromise;
export function setupOutdoorLight(scene,renderer,sun){
  return outdoorPromise??=(async()=>{
    const sky=await new RGBELoader().loadAsync(new URL('sky.hdr',root).href);
    sky.mapping=THREE.EquirectangularReflectionMapping;
    const pmrem=new THREE.PMREMGenerator(renderer);
    const filtered=pmrem.fromEquirectangular(sky);
    scene.environment=filtered.texture;scene.environmentIntensity=.75;
    scene.background=sky;scene.backgroundIntensity=.75;
    scene.backgroundBlurriness=0;
    scene.fog=new THREE.FogExp2(0xc8d7e5,.00065);
    scene.traverse(o=>{if(o.isHemisphereLight)o.intensity=.55;});
    sun.intensity=2.2;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.95;
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    pmrem.dispose();
  })().catch(e=>{console.warn('Outdoor HDR unavailable',e.message);outdoorPromise=null;});
}
