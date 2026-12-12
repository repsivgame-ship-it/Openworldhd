import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const root=new URL('../assets/district/',import.meta.url),loader=new GLTFLoader(),templates=[];
let pending;
export function loadBuildingAssets(){
 return pending??=(async()=>{
  const list=await fetch(new URL('manifest.json',root)).then(r=>{if(!r.ok)throw Error('Asset manifest unavailable');return r.json()});
  await Promise.all(list.filter(m=>!m.id.startsWith('car-')).map(async m=>{
   try{
    const g=await loader.loadAsync(new URL(m.file,root).href),model=g.scene;
    model.updateMatrixWorld(true);
    const b=new THREE.Box3().setFromObject(model),s=b.getSize(new THREE.Vector3()),c=b.getCenter(new THREE.Vector3());
    if(![s.x,s.y,s.z].every(v=>Number.isFinite(v)&&v>.001))throw Error('invalid bounds');
    // Keep source geometry untouched and share buffers/materials between copies.
    let tris=0;model.traverse(o=>{if(o.isMesh){tris+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;o.castShadow=true;o.receiveShadow=true;}});
    if(tris<1000||tris>150000)throw Error('unexpected triangle count');
    templates.push({id:m.id,source:m.source,model,s,c,bottom:b.min.y,tris});
   }catch(e){console.warn('Building asset rejected',m.id,e.message)}
  }));
  templates.sort((a,b)=>a.id.localeCompare(b.id));
 })().catch(e=>console.warn('Building library unavailable',e.message));
}
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function inside(p,ring){
 let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;
}
function rectangle(ring){
 let best=null,area=0;for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];area+=a[0]*b[1]-a[1]*b[0];}
 area=Math.abs(area)*.5;
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<1)continue;
  const u=[(b[0]-a[0])/l,(b[1]-a[1])/l],v=[-u[1],u[0]];
  const xs=ring.map(p=>p[0]*u[0]+p[1]*u[1]),ys=ring.map(p=>p[0]*v[0]+p[1]*v[1]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),w=x1-x0,d=y1-y0;
  if(!best||w*d<best.w*best.d)best={u,v,w,d,x:(x0+x1)/2,y:(y0+y1)/2};
 }
 if(!best||area/(best.w*best.d)<.78)return null;return best;
}
function nearestRoad(x,n,roads){
 let best=null;
 for(const r of roads){if(r.bridge||r.tunnel||r.width<4||/rail|tram|footway|path/.test(r.kind||''))continue;
  for(let i=1;i<r.line.length;i++){let a=r.line[i-1],b=r.line[i],dx=b[0]-a[0],dy=b[1]-a[1],t=THREE.MathUtils.clamp(((x-a[0])*dx+(n-a[1])*dy)/(dx*dx+dy*dy||1),0,1),p=[a[0]+dx*t,a[1]+dy*t],dist=Math.hypot(x-p[0],n-p[1]);if(!best||dist<best.dist)best={p,dist};}
 }return best;
}
export function makeAssetBuildings(group,roads,radius){
 const used={},detail=new THREE.Group();detail.name='imported-buildings';let count=0,triangles=0;
 function add({ring,holes,height,ground,style,heritage,house,minH}){
  // Do not replace surveyed landmarks, non-rectangular footprints, or elevated building parts.
  if(heritage||minH||holes.length||height<2.8||height>90||count>=130||triangles>2400000||!templates.length)return false;
  const q=rectangle(ring);if(!q||Math.min(q.w,q.d)<4.5||Math.max(q.w,q.d)>65)return false;
  const center=[q.u[0]*q.x+q.v[0]*q.y,q.u[1]*q.x+q.v[1]*q.y],road=nearestRoad(...center,roads);
  const candidates=[];
  for(const t of templates){
   const home=t.id.startsWith('house-');
   if(house && !home)continue;
   if(!house && home && height>8)continue;
   if(!home && height<5)continue;
   if(height>32&&!['office','tower'].includes(t.id))continue;
   if(height<18&&t.id==='tower')continue;
   if(style==='industrial')continue;
   for(let rot=0;rot<4;rot++){
    const swapped=rot%2===1,tw=swapped?t.s.z:t.s.x,td=swapped?t.s.x:t.s.z;
    // Maintain proportions; only modest deviations from the source model are allowed.
    const sx=(q.w*.86)/tw,sz=(q.d*.86)/td,sy=(home?height+Math.min(1.5,height*.28):height)/t.s.y;
    if(Math.max(sx,sz,sy)/Math.min(sx,sz,sy)>2.65)continue;
    const score=Math.abs(Math.log(sx/sz))+Math.abs(Math.log(sy/Math.sqrt(sx*sz)))+.14*(used[t.id]||0);
    const heading=Math.atan2(q.u[1],q.u[0])+rot*Math.PI/2;
    // Front is conventionally +Z; favor the road-facing side rather than a blank back.
    const front=[Math.sin(heading),-Math.cos(heading)];
    const face=road?(front[0]*(road.p[0]-center[0])+front[1]*(road.p[1]-center[1]))/Math.max(1,road.dist):0;
    candidates.push({t,rot,sx,sz,sy,heading,score:score-.25*face});
   }
  }
  candidates.sort((a,b)=>a.score-b.score);
  const c=candidates[0];if(!c)return false;
  // Check all inset rectangle corners against actual footprint.
  for(const i of [-1,1])for(const j of [-1,1]){
   const p=[center[0]+i*q.u[0]*q.w*.43+j*q.v[0]*q.d*.43,center[1]+i*q.u[1]*q.w*.43+j*q.v[1]*q.d*.43];if(!inside(p,ring))return false;
  }
  const obj=new THREE.Group(),inner=c.t.model.clone(true);
  inner.position.set(-c.t.c.x,-c.t.bottom,-c.t.c.z);obj.add(inner);
  obj.scale.set(c.rot%2?c.sz:c.sx,c.sy,c.rot%2?c.sx:c.sz);
  obj.rotation.y=c.heading;obj.position.set(center[0],ground,-center[1]);obj.name='building-'+c.t.id;
  detail.add(obj);used[c.t.id]=(used[c.t.id]||0)+1;count++;triangles+=c.t.tris;
  return true;
 }
 function finish(){if(count)group.add(detail);group.userData.assetBuildings={count,triangles,types:used,sources:templates.filter(t=>used[t.id]).map(t=>t.source)};}
 return {add,finish};
}
