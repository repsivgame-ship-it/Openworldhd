import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
const $=id=>document.getElementById(id),root=new URL('../assets/district/',import.meta.url),materials=new URL('../assets/realism/',import.meta.url);
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
$('stage').append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0xb7d2e7);scene.fog=new THREE.FogExp2(0xc0d5e6,.0023);
const camera=new THREE.PerspectiveCamera(67,innerWidth/innerHeight,.08,800);
const city=new THREE.Group();city.name='Bay District';scene.add(city);
const sun=new THREE.DirectionalLight(0xffebce,3.3);sun.position.set(-65,95,-38);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-105,right:105,top:105,bottom:-105,near:1,far:240});sun.shadow.normalBias=.07;sun.shadow.bias=-.00015;scene.add(sun,sun.target);
scene.add(new THREE.HemisphereLight(0xd8eaff,0x89776a,1.25));
const loader=new GLTFLoader(),textureLoader=new THREE.TextureLoader(),boxes=[],templates=new Map(),assets=[];
let manifest=[],yaw=0,pitch=0,mode='walk',jumpY=0,vy=0,player=new THREE.Vector3(3,1.72,31);
const clamp=THREE.MathUtils.clamp;
function status(s){$('loading').textContent=s;}
function getTex(name,scaleX,scaleY,normal=false){return textureLoader.loadAsync(new URL(name,materials).href).then(t=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(scaleX,scaleY);t.colorSpace=normal?THREE.NoColorSpace:THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;}).catch(()=>null)}
async function surface(name,rx,ry,color){
 const [map,normalMap,roughnessMap]=await Promise.all([getTex(name+'-diff.jpg',rx,ry),getTex(name+'-nor.jpg',rx,ry,true),getTex(name+'-rough.jpg',rx,ry,true)]);
 return new THREE.MeshStandardMaterial({color:map?0xffffff:color,map,normalMap,roughnessMap,roughness:1,normalScale:new THREE.Vector2(.45,.45)});
}
function slab(w,d,x,z,y,h,mat,name){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.name=name;m.position.set(x,y-h/2,z);m.receiveShadow=true;city.add(m);return m;}
const paint=new THREE.MeshStandardMaterial({color:0xe9e5d7,roughness:.93}),yellow=new THREE.MeshStandardMaterial({color:0xd9a63d,roughness:.9});
function stripe(w,d,x,z,mat=paint){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),mat);m.rotation.x=-Math.PI/2;m.position.set(x,.016,z);m.receiveShadow=true;city.add(m);}
async function roads(){
 const asphalt=await surface('asphalt',95,95,0x55585a),concrete=await surface('pavement',25,25,0xaaa79c),grass=await surface('grass',15,15,0x6a7950);
 slab(260,260,0,0,0,.3,asphalt,'continuous asphalt ground');
 const centers=[-47,47];
 for(const x of centers)for(const z of centers){slab(78,78,x,z,.17,.19,concrete,'raised sidewalk block');}
 // center intersection and 4 road approaches, with curb height and lane markings.
 for(let q=-121;q<=121;q+=9){if(Math.abs(q)<12)continue;stripe(.12,3,0,q,yellow);stripe(3,.12,q,0,yellow);}
 for(const sign of [-1,1]){for(let q=12;q<126;q+=15){stripe(.10,12,sign*6.8,sign*q);stripe(12,.10,sign*q,-sign*6.8);}}
 for(const sign of [-1,1])for(let q=-5;q<=5;q++){stripe(.42,3.4,q*1.12,sign*10.4);stripe(3.4,.42,sign*10.4,q*1.12);}
 slab(13,10,64,15,.20,.20,grass,'planted pocket');
}
async function loadAsset(id,url,source){const g=await loader.loadAsync(url);g.scene.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(g.scene),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());if(!Number.isFinite(size.y)||size.y<.001||Math.max(size.x,size.z)<.001)throw Error('invalid bounds '+id);g.scene.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;if(o.material){for(const m of [].concat(o.material)){m.envMapIntensity=.9;if(m.map)m.map.anisotropy=4;}}}});templates.set(id,{scene:g.scene,size,center,bottom:bounds.min.y});assets.push({id,source});}
function place(id,x,z,angle,maxW,maxD,height,solid=true){const t=templates.get(id);if(!t)return null;const item=new THREE.Group(),inner=t.scene.clone(true);inner.position.set(-t.center.x,-t.bottom,-t.center.z);item.add(inner);let scale=Math.min(maxW/t.size.x,maxD/t.size.z,height/t.size.y);if(!solid)scale=height/t.size.y;item.scale.setScalar(scale);item.rotation.y=angle;item.position.set(x,.18,z);item.name=id;city.add(item);item.updateMatrixWorld(true);if(solid){const box=new THREE.Box3().setFromObject(item);boxes.push(box);}return item;}
function buildBlocks(){
 const ids=manifest.filter(a=>templates.has(a.id)).map(a=>a.id);const prefer=(id,fallback)=>templates.has(id)?id:ids[fallback%ids.length]; 
 // Deliberately arranged building plots, independently scaled imported models only.
 const specs=[
 ['corner',-24,-24,0,27,27,30],['deco',24,-24,Math.PI,27,28,30],['commercial',-24,24,Math.PI,27,27,24],['cafe',24,24,Math.PI,25,25,14],
 ['office',-62,-24,0,32,28,40],['tower',24,-62,0,31,34,72],['apartments',-24,-62,0,29,30,30],['office',62,-24,Math.PI/2,32,28,48],
 ['deco',-62,24,Math.PI,32,28,27],['apartments',-24,62,Math.PI,28,33,28],['commercial',24,62,Math.PI,31,33,30],['corner',62,24,-Math.PI/2,31,28,27],
 ['tower',-65,-65,0,34,34,73],['office',65,-65,Math.PI/2,33,34,56],['apartments',-65,65,Math.PI,33,34,33],['tower',65,65,Math.PI,34,34,68]
 ];
 for(const [i,s] of specs.entries()){const [id,...args]=s;place(prefer(id,i),...args);}
 for(const sign of [-1,1])for(const q of [-70,-48,-26,26,48,70]){
  place('palm',sign*10.5,q,0,1,1,7,false);
  place('lamp',q,sign*10.4,sign>0?0:Math.PI,1,1,5,false);
 }
}
async function main(){
 manifest=await fetch(new URL('manifest.json',root)).then(r=>r.json());
 await Promise.all([roads(),new RGBELoader().loadAsync(new URL('environment.hdr',root).href).then(h=>{h.mapping=THREE.EquirectangularReflectionMapping;scene.environment=h;scene.environmentIntensity=.75;}).catch(()=>{}),...manifest.map(m=>loadAsset(m.id,new URL(m.file,root).href,m.source).catch(e=>console.warn(e))),loadAsset('palm',new URL('props/palm.glb',materials).href,'https://mint.gg/free-3d-models/palm-tree').catch(()=>{}),loadAsset('lamp',new URL('props/lamp/street_lamp_01_1k.gltf',materials).href,'https://polyhaven.com/a/street_lamp_01').catch(()=>{})]);
 if(manifest.filter(a=>templates.has(a.id)).length<2)throw Error('Nicht genug Gebäudemodelle geladen');
 buildBlocks();$('stats').textContent=boxes.length+' Gebäude · '+manifest.filter(a=>templates.has(a.id)).length+' Modelltypen';
 $('credits').innerHTML='<strong>Quellen</strong><p>Eigenständig arrangiertes Viertel, keine exakte Miami-Rekonstruktion. Gebäude von Mint (CC0 laut Anbieter; teilweise KI-generiert), Materialien und Laternen von Poly Haven (CC0).</p>'+assets.map(a=>'<a target="_blank" rel="noopener" href="'+a.source+'">'+a.id+'</a>').join('');
 $('loading').hidden=true;$('export').disabled=false;window.district={scene,camera,renderer,city,boxes,assets,manifest,player,setCamera:(eye,target)=>{camera.position.fromArray(eye);camera.lookAt(...target);renderer.render(scene,camera);},stop:()=>renderer.setAnimationLoop(null)};
}
const keys=new Set();addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='Space'){e.preventDefault();jump();}});addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
function jump(){if(mode==='walk'&&jumpY<=.01)vy=4.8;else if(mode==='fly')player.y+=2;}
$('jump').onpointerdown=jump;
let look=null;renderer.domElement.onpointerdown=e=>{look=[e.clientX,e.clientY];renderer.domElement.setPointerCapture(e.pointerId)};renderer.domElement.onpointermove=e=>{if(!look)return;yaw-=(e.clientX-look[0])*.004;pitch=clamp(pitch-(e.clientY-look[1])*.004,-1.45,1.45);look=[e.clientX,e.clientY]};renderer.domElement.onpointerup=renderer.domElement.onpointercancel=()=>look=null;
let joyX=0,joyY=0;const joy=$('joy');function joyMove(e){const r=joy.getBoundingClientRect();joyX=clamp((e.clientX-r.left-r.width/2)/44,-1,1);joyY=clamp((e.clientY-r.top-r.height/2)/44,-1,1);$('knob').style.transform='translate('+joyX*35+'px,'+joyY*35+'px)';}joy.onpointerdown=e=>{joy.setPointerCapture(e.pointerId);joyMove(e)};joy.onpointermove=e=>{if(joy.hasPointerCapture(e.pointerId))joyMove(e)};joy.onpointerup=joy.onpointercancel=()=>{joyX=joyY=0;$('knob').style.transform='none';};
$('mode').onclick=()=>{mode=mode==='walk'?'fly':'walk';player.set(3,mode==='walk'?1.72:35,31);pitch=mode==='walk'?0:-.35;$('mode').textContent=mode==='walk'?'Drohne':'Zu Fuß'};
$('sources').onclick=()=>$('credits').hidden=!$('credits').hidden;
$('export').onclick=async()=>{const b=$('export');b.disabled=true;b.textContent='Export …';try{const data=await new GLTFExporter().parseAsync(city,{binary:true,maxTextureSize:2048});const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}));a.download='bay-district.glb';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);}finally{b.disabled=false;b.textContent='GLB';}};
function clear(x,z){return Math.abs(x)<120&&Math.abs(z)<120&&!boxes.some(b=>x>b.min.x-.4&&x<b.max.x+.4&&z>b.min.z-.4&&z<b.max.z+.4);}
let last=performance.now();renderer.setAnimationLoop(t=>{const dt=Math.min(.05,(t-last)/1000);last=t;const f=(keys.has('KeyW')?1:0)-(keys.has('KeyS')?1:0)-joyY,r=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+joyX,speed=(mode==='fly'?19:keys.has('ShiftLeft')?7:4.5)*dt;
 const dx=(Math.cos(yaw)*r-Math.sin(yaw)*f)*speed,dz=(-Math.sin(yaw)*r-Math.cos(yaw)*f)*speed;
 if(mode==='fly'){player.x=clamp(player.x+dx,-123,123);player.z=clamp(player.z+dz,-123,123);if(keys.has('KeyQ'))player.y-=8*dt;if(keys.has('KeyE'))player.y+=8*dt;player.y=clamp(player.y,3,120);}else{if(clear(player.x+dx,player.z))player.x+=dx;if(clear(player.x,player.z+dz))player.z+=dz;vy-=9.81*dt;jumpY+=vy*dt;if(jumpY<0){jumpY=0;vy=0;}player.y=1.72+jumpY;}
 camera.position.copy(player);camera.rotation.order='YXZ';camera.rotation.set(pitch,yaw,0);renderer.render(scene,camera);
});
addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();});
main().catch(e=>{status('Laden fehlgeschlagen: '+e.message);console.error(e);});
