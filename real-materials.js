import * as THREE from 'three';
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
  return pending ??= Promise.all(['asphalt','pavement','facade'].map(async name=>{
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
  configure(kit.road,'asphalt',3,4);
  configure(kit.roadLine,'asphalt',3,4,true);
  configure(kit.sidewalk,'pavement',1,1,false,true);
  configure(kit.paved,'pavement',2,2);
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
