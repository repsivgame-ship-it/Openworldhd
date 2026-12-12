import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
// Batched architectural relief, metres. Not survey data; restrained approximation.
export function makeArchitecture(){
  const batches=new Map();
  const colors={metal:0x505c60,concrete:0xbab9b1,stone:0xc2b7a4,dark:0x343b3c};
  let boxes=0;
  const unit=new THREE.BoxGeometry(1,1,1).toNonIndexed(), p=unit.attributes.position,n=unit.attributes.normal,u=unit.attributes.uv;
  function box(key,cx,cy,cz,dx,dz,length,height,depth){
    if(boxes>=14000||length<.04||height<.04||depth<.025)return;boxes++;
    let b=batches.get(key);if(!b)batches.set(key,b={p:[],n:[],u:[]});
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)*length,z=p.getZ(i)*depth;
      b.p.push(cx+dx*x-dz*z,cy+p.getY(i)*height,cz+dz*x+dx*z);
      b.n.push(dx*n.getX(i)-dz*n.getZ(i),n.getY(i),dz*n.getX(i)+dx*n.getZ(i));
      b.u.push(u.getX(i),u.getY(i));
    }
  }
  function wall(ring,ground,top,floor,bay,style,shop=false){
    if(!['modern','concrete','brick','stone','render','house'].includes(style))return;
    if(top-ground<3||floor<2.2)return;
    const modern=style==='modern', concrete=style==='concrete';
    const key=modern?'metal':concrete?'concrete':'stone';
    for(let i=0;i<ring.length;i++){
      const a=ring[i],q=ring[(i+1)%ring.length];if(a.seam)continue;
      const len=Math.hypot(q[0]-a[0],q[1]-a[1]);if(len<2.5)continue;
      const dx=(q[0]-a[0])/len,dz=-(q[1]-a[1])/len;
      // exterior is left of the edge in world X/Z, the BoxGeometry local +Z.
      const ox=-dz,oz=dx;
      const at=(key,t,y,l,h,d,offset)=>box(key,a[0]+dx*t+ox*offset,y,-a[1]+dz*t+oz*offset,dx,dz,l,h,d);
      const bays=Math.max(1,Math.round(len/bay)), spacing=len/bays;
      if(modern||concrete){
        for(let y=ground+floor;y<top-.12;y+=floor)at(key,len/2,y,len,.10,modern?.13:.22,.045);
        for(let k=1;k<bays;k++)at(key,k*spacing,(ground+top)/2,.075,top-ground,.12,.04);
      }else if(!shop){
        const h=top-ground;
        // Slim cornice instead of indiscriminate fake balconies.
        if(h>=6)at(key,len/2,top-.12,len,.14,.23,.055);
      }
    }
  }
  function addTo(group){
    for(const [key,b] of batches){
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(b.p,3));
      g.setAttribute('normal',new THREE.Float32BufferAttribute(b.n,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute(b.u,2));
      const m=new THREE.Mesh(mergeVertices(g),new THREE.MeshStandardMaterial({color:colors[key],roughness:key==='metal'?.5:.84,metalness:key==='metal'?.25:0}));
      m.name='architecture-'+key;m.material.name=m.name;m.castShadow=true;m.receiveShadow=true;group.add(m);
    }
    unit.dispose();group.userData.architectureBoxes=boxes;
  }
  return {wall,addTo};
}
