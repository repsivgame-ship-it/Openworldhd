import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const root=new URL('../assets/realism/props/',import.meta.url),loader=new GLTFLoader();
let models={},pending;
export function loadUrbanProps(){
  return pending ??= Promise.all([['palm','palm.glb'],['lamp','lamp/street_lamp_01_1k.gltf']].map(async ([name,file])=>{
    try {
      const loaded=await loader.loadAsync(new URL(file,root).href);
      const model=loaded.scene;
      model.updateMatrixWorld(true);
      const bounds=new THREE.Box3().setFromObject(model),sz=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
      if(!Number.isFinite(sz.y)||sz.y<.01)throw Error('invalid model bounds');
      const obj=new THREE.Group(),inner=new THREE.Group();inner.add(model);
      inner.position.set(-center.x,-bounds.min.y,-center.z);obj.add(inner);
      obj.userData.originalHeight=sz.y;
      obj.traverse(o=>{
        if(!o.isMesh)return;
        o.castShadow=true;o.receiveShadow=true;
        const g=o.geometry;if(!g.getAttribute('normal'))g.computeVertexNormals();
        if(!g.getAttribute('uv'))g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
        if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
      });
      models[name]=obj;
    } catch(e){console.warn('Street prop unavailable',name,e.message);}
  }));
}
export function addUrbanProps(group,{roads,radius,terrainAt,blocked,lat,lon}){
  const tropical=Math.abs(lat)<32&&Math.abs(lat)>5;
  const props=new THREE.Group();props.name='street-props';
  const placed=[];
  const maxPalm=Math.min(24,Math.max(4,Math.round(radius/17))),maxLamp=Math.min(32,Math.max(5,Math.round(radius/13)));
  const counts={palm:0,lamp:0};
  function put(kind,x,n,height,angle){
    if(!models[kind]||blocked(x,n)||Math.hypot(x,n)>radius*.96||placed.some(p=>Math.hypot(p[0]-x,p[1]-n)<5))return false;
    const o=models[kind].clone(true);o.name='urban-'+kind;
    o.position.set(x,terrainAt(x,n)+.13,-n);o.rotation.y=angle;
    o.scale.setScalar(height/models[kind].userData.originalHeight);
    props.add(o);placed.push([x,n]);counts[kind]++;return true;
  }
  // Sidewalk candidates only: keep trees and lamps away from carriageways, buildings and water.
  for(const r of roads){
    if(r.bridge||r.tunnel||!Number.isFinite(r.width)||r.width<5||r.line.length<2||/rail|tram|path|footway|pedestrian/.test(r.kind||''))continue;
    const sides=[r.sides?.left?1:0,r.sides?.right?-1:0].filter(Boolean);
    if(!sides.length)continue;
    let travelled=0,next=7+(Math.abs(r.line[0][0]*.37)%13);
    for(let i=1;i<r.line.length;i++){
      const a=r.line[i-1],b=r.line[i],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(len<.1)continue;
      while(next<travelled+len){
        const t=(next-travelled)/len;
        const side=sides[Math.floor(next/27)%sides.length];
        const e=a[0]+dx*t-side*dy/len*(r.width*.5+.7);
        const n=a[1]+dy*t+side*dx/len*(r.width*.5+.7);
        const angle=Math.atan2(dx,dy);
        if(tropical&&counts.palm<maxPalm&&Math.floor(next/27)%2===0)put('palm',e,n,6.2+(next%2.1),angle);
        else if(counts.lamp<maxLamp)put('lamp',e,n,4.2,angle);
        next+=27;
      }
      travelled+=len;
    }
  }
  if(props.children.length)group.add(props);
  group.userData.streetProps=counts;
  return counts;
}
