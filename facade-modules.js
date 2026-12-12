import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
const kitURL=new URL('../assets/facade-kit/kit.gltf',import.meta.url);
const templates=new Map();let loading;
export function loadFacadeModules(){
 return loading??=(async()=>{
  const gltf=await new GLTFLoader().loadAsync(kitURL.href);
  gltf.scene.updateMatrixWorld(true);
  for(const [name,names] of Object.entries({
   large:['wall_window_centered_large_01','window_centered_large_01'],
   small:['wall_window_centered_small_01','window_centered_small_01'],
   double:['wall_window_centered_double_01','window_centered_double_01'],
   entry:['wall_door_centered_large_01','door_centered_large_01'],
   blank:['wall_standard_standard_01']
  })){
   const meshes=names.map(n=>gltf.scene.getObjectByName(n));if(meshes.some(x=>!x))continue;
   const box=new THREE.Box3();for(const m of meshes)box.union(new THREE.Box3().setFromObject(m));
   const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
   if(size.x<.5||size.y<1||size.z>size.x)continue;
   const pieces=[];
   for(const root of meshes)root.traverse(o=>{
    if(!o.isMesh||Array.isArray(o.material))return;
    const g=o.geometry.clone();g.applyMatrix4(o.matrixWorld);
    g.translate(-center.x,-box.min.y,-box.min.z);
    const pos=g.getAttribute('position'),normal=g.getAttribute('normal'),uv=g.getAttribute('uv');
    if(!normal)g.computeVertexNormals();
    if(!uv)g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(pos.count*2),2));
    for(const a of Object.keys(g.attributes))if(!['position','normal','uv'].includes(a))g.deleteAttribute(a);
    if(!g.index)g.setIndex(Array.from({length:pos.count},(_,i)=>i));
    const mat=o.material;mat.roughness=Math.max(.35,mat.roughness??.7);mat.envMapIntensity=.8;
    pieces.push({g,mat,tris:g.index.count/3});
   });
   if(pieces.length)templates.set(name,{size,pieces,tris:pieces.reduce((s,p)=>s+p.tris,0)});
  }
  console.info('FACADE_TEMPLATES '+JSON.stringify([...templates].map(([n,t])=>({n,size:t.size.toArray(),tris:t.tris}))));
 })().catch(e=>console.warn('Facade kit unavailable',e.message));
}
export function makeFacadeModules(group){
 const buckets=new Map();let panels=0,triangles=0,buildings=0;
 function add(ring,y0,y1,floor,seed,style){
  if(templates.size<4||ring.length<3||y1-y0<3||panels>=450||triangles>450000||style==='industrial')return 0;
  let height=Math.min(y1-y0,Math.max(floor,Math.min(2*floor,8)));
  let floors=Math.max(1,Math.round(height/floor));height=floors*floor;if(height>y1-y0+.01){floors=1;height=y1-y0;}
  // Reserve enough budget to cover every edge of this ring before replacing it.
  const sides=[];let estimated=0;
  for(let i=0;i<ring.length;i++){
   const a=ring[i],b=ring[(i+1)%ring.length];if(a.seam)return 0;
   const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<1.6)return 0;
   const count=Math.max(1,Math.round(len/3.5));sides.push({a,b,len,count});estimated+=count*floors;
  }
  const maxTris=Math.max(...[...templates.values()].map(t=>t.tris));
  if(panels+estimated>450||triangles+estimated*maxTris>600000)return 0;
  const variants=['large','small','double'];const variant=variants[Math.abs(Math.floor(seed*1000))%variants.length];
  for(let side=0;side<sides.length;side++){
   const {a,b,len,count}=sides[side],dx=(b[0]-a[0])/len,dz=-(b[1]-a[1])/len,w=len/count,h=height/floors,angle=-Math.atan2(dz,dx);
   // +Z is the outer-facing direction for CCW source rings in X/-Z coordinates.
   const outward=new THREE.Vector3(-dz,0,dx);
   for(let f=0;f<floors;f++)for(let j=0;j<count;j++){
    const name=f===0&&side===0&&j===Math.floor(count/2)?'entry':variant;
    const t=templates.get(name)||templates.get('large'),center=new THREE.Vector3(a[0]+dx*w*(j+.5),y0+f*h,-a[1]+dz*w*(j+.5));
    // Keep the facade's rear edge slightly inside the building footprint.
    center.addScaledVector(outward,-.16);
    const mx=new THREE.Matrix4().compose(center,new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),angle),new THREE.Vector3(w/t.size.x,h/t.size.y,Math.min(.85,.45/t.size.z)));
    for(const p of t.pieces){const g=p.g.clone().applyMatrix4(mx);if(!buckets.has(p.mat))buckets.set(p.mat,[]);buckets.get(p.mat).push(g);}
    panels++;triangles+=t.tris;
   }
  }
  buildings++;return height;
 }
 function finish(){
  for(const [mat,geos] of buckets){const g=mergeGeometries(geos);if(g){const m=new THREE.Mesh(g,mat);m.name='modular-facades';m.castShadow=true;m.receiveShadow=true;group.add(m);}for(const geo of geos)geo.dispose();}
  group.userData.facadeModules={panels,triangles,buildings};
 }
 return {add,finish};
}