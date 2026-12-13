import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
const $=id=>document.getElementById(id),root=new URL('./assets/city/',import.meta.url),clamp=T.MathUtils.clamp;
const testMode=new URLSearchParams(location.search).has('test'),mobile=matchMedia('(pointer:coarse)').matches;
const renderer=new T.WebGLRenderer({antialias:!mobile&&!testMode,preserveDrawingBuffer:true,powerPreference:'high-performance'});
renderer.setPixelRatio(testMode?1:Math.min(devicePixelRatio,mobile?1.15:1.5));renderer.setSize(innerWidth,innerHeight);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1;renderer.shadowMap.enabled=!mobile&&!testMode;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;document.body.prepend(renderer.domElement);
const scene=new T.Scene();scene.background=new T.Color(0xb9d3e6);scene.fog=new T.FogExp2(0xc3d1df,.00165);
const camera=new T.PerspectiveCamera(67,innerWidth/innerHeight,.1,1800);
const sun=new T.DirectionalLight(0xffeddb,2.4);sun.position.set(-65,90,35);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-65,right:65,top:65,bottom:-65,near:1,far:240});sun.shadow.normalBias=.06;sun.shadow.bias=-.00015;scene.add(sun,sun.target,new T.HemisphereLight(0xe4efff,0x89796a,.85));
const pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(new RoomEnvironment(),.04).texture;scene.environmentIntensity=.75;pm.dispose();
const loader=new GLTFLoader().setKTX2Loader(new KTX2Loader().setTranscoderPath(new URL('./three/examples/jsm/libs/basis/',import.meta.url).href).detectSupport(renderer));
const textureLoader=new T.TextureLoader(),world=new T.Group();scene.add(world);
const templates=new Map(),chunks=[],boxes=[],coreWalls=[],coreGround=[],groundRay=new T.Raycaster(),down=new T.Vector3(0,-1,0);let core=null,manifest=[],seed=10307,corePromise=null;let professional=[];
const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
const HALF=700,STEP=200,roads=[-700,-500,-300,-100,100,300,500,700];
const player=new T.Vector3(104,1.72,2),carPos=new T.Vector3(104,.08,-12);let car,carHeading=0,speed=0,yaw=0,pitch=0,driving=false,third=false,paused=true,cash=0,job=0,phase=0,complete=0,notice='',noticeUntil=0,ready=false;
const jobs=[{title:'Lieferdienst',start:[100,18],pickup:[-100,300],drop:[500,-100],pay:120},{title:'Stadtrundfahrt',start:[500,-100],pickup:[300,500],drop:[-500,-300],pay:240}];
const target=()=>phase===0?jobs[job].start:phase===1?jobs[job].pickup:jobs[job].drop;
function message(s){notice=s;noticeUntil=performance.now()+4000;$('msg').textContent=s;}
function jobHUD(){$('cash').textContent='€'+cash;$('job').textContent=jobs[job].title+' · '+(phase===0?'Zum Startpunkt':phase===1?'Abholung':'Zum Ziel')+' · '+Math.round(Math.hypot(player.x-target()[0],player.z-target()[1]))+' m';}
function tex(name,kind){return textureLoader.loadAsync(new URL(name+'-'+kind+'.jpg',root).href).then(t=>{t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=kind==='diff'?T.SRGBColorSpace:T.NoColorSpace;t.anisotropy=4;return t}).catch(()=>null)}
async function material(name,color){let [map,normalMap,roughnessMap]=await Promise.all(['diff','nor','rough'].map(k=>tex(name,k)));return new T.MeshStandardMaterial({color:map?0xffffff:color,map,normalMap,roughnessMap,roughness:1,normalScale:new T.Vector2(.36,.36)});}
function plane(w,d,x,z,y,m,repeat=3,parent=world){const g=new T.PlaneGeometry(w,d);const uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w/repeat,uv.getY(i)*d/repeat);const mesh=new T.Mesh(g,m);mesh.rotation.x=-Math.PI/2;mesh.position.set(x,y,z);mesh.receiveShadow=true;parent.add(mesh);return mesh;}
const paint=new T.MeshStandardMaterial({color:0xe6e1d3,roughness:1}),yellow=new T.MeshStandardMaterial({color:0xd9ad54,roughness:.9});
function paintBatch(points,mat){const g=new T.BufferGeometry(),p=[];for(const [x,z,w,d] of points){const a=x-w/2,b=x+w/2,c=z-d/2,e=z+d/2;p.push(a,.032,c,a,.032,e,b,.032,e,a,.032,c,b,.032,e,b,.032,c)}g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.computeVertexNormals();world.add(new T.Mesh(g,mat))}
async function loadAsset(m){try{const g=await loader.loadAsync(new URL(m.file,m.base||root).href);g.scene.updateMatrixWorld(true);const b=new T.Box3().setFromObject(g.scene),size=b.getSize(new T.Vector3()),center=b.getCenter(new T.Vector3());if(![size.x,size.y,size.z].every(n=>Number.isFinite(n)&&n>.001))throw Error('invalid bounds');g.scene.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=true;for(const m of [].concat(o.material)){m.envMapIntensity=.8;if(m.map)m.map.anisotropy=4}}});templates.set(m.id,{...m,scene:g.scene,size,center,bottom:b.min.y});}catch(e){console.warn('Asset skipped',m.id,e.message)}}
function put(id,x,z,angle,w,d,h,parent,solid=false){let a=templates.get(id);if(!a)return null;const item=new T.Group(),inner=a.scene.clone(true);inner.position.set(-a.center.x,-a.bottom,-a.center.z);item.add(inner);let scale=Math.min(w/a.size.x,d/a.size.z,h/a.size.y);if(!solid)scale=h/a.size.y;item.scale.setScalar(scale);item.rotation.y=angle;item.position.set(x,.16,z);item.name=id;parent.add(item);item.updateMatrixWorld(true);if(solid){const box=new T.Box3().setFromObject(item);boxes.push({box,item});}return item;}
function pick(kind){const a=[...templates.values()].filter(m=>m.kind===kind);return a.length?a[Math.floor(rand()*a.length)].id:null}
async function city(){
 const [asphalt,walk,grass]=await Promise.all([material('road',0x45484b),material('walk',0xb7b0a5),material('grass',0x667e4b')]);
 plane(1400,1400,0,0,-.045,grass,5);const markings=[],centerLines=[];
 for(const a of roads.slice(1,-1)){
  plane(15,1400,a,0,0,asphalt,5);plane(1400,15,0,a,.002,asphalt,5);
  for(const s of [-1,1])for(let q=-600;q<=600;q+=200){plane(3.2,178,a+s*9.1,q,.13,walk,3);plane(178,3.2,q,a+s*9.1,.135,walk,3);}
  for(let q=-690;q<700;q+=12){if(roads.some(r=>Math.abs(r-q)<15))continue;centerLines.push([a,q,.12,3.6],[q,a,3.6,.12]);}
  for(const b of roads.slice(1,-1))for(const s of [-1,1])for(let q=-5;q<=5;q++){markings.push([a+q*1.1,b+s*10,.46,3],[a+s*10,b+q*1.1,3,.46]);}
 }
 paintBatch(markings,paint);paintBatch(centerLines,yellow);
 const buildingTypes=[...templates.values()].filter(a=>['building','home','shop','tower'].includes(a.kind));
 for(let ix=-3;ix<=3;ix++)for(let iz=-3;iz<=3;iz++){
  // The detailed bistro is optional. The central block is usable even before it loads.
  const x=ix*STEP,z=iz*STEP,chunk=new T.Group();chunk.name='block-'+ix+'-'+iz;world.add(chunk);chunks.push({chunk,x,z});
  const park=(ix===0&&iz===0)||(ix===2&&iz===1)||(ix===-2&&iz===-1)||(ix===1&&iz===-3);
  const residential=Math.abs(ix)+Math.abs(iz)>3;
  plane(176,176,x,z,.13,park||residential?grass:walk,4,chunk);
  if(park){plane(5,170,x,z,.15,walk,3,chunk);plane(170,5,x,z,.15,walk,3,chunk);if(ix!==0||iz!==0)for(let n=0;n<12;n++){const id=pick('tree');if(id)put(id,x+(rand()-.5)*140,z+(rand()-.5)*140,rand()*6.28,8,8,5+rand()*5,chunk);}for(const d of [-1,1]){put('painted_wooden_bench',x+6*d,z+15,Math.PI/2,2,1,1,chunk);}}
  else{
   const n=residential?4:3,span=150/n;
   for(let a=0;a<n;a++)for(let b=0;b<n;b++){
    let id=pick(residential?'home':(Math.abs(ix)+Math.abs(iz)<3&&rand()<.25?'tower':rand()<.3?'shop':'building'))||buildingTypes[Math.floor(rand()*buildingTypes.length)].id;
    let px=x-75+span*(a+.5)+(rand()-.5)*5,pz=z-75+span*(b+.5)+(rand()-.5)*5,height=residential?5+rand()*4:12+rand()*15;
    if(templates.get(id)?.kind==='tower')height=35+rand()*25;
    put(id,px,pz,Math.PI/2*Math.floor(rand()*4),span*.84,span*.84,height,chunk,true);
    if(residential&&rand()<.40)put(pick('tree'),px+span*.34,pz+span*.34,rand()*6.28,6,6,5+rand()*4,chunk);
   }
  }
  if(ix!==0||iz!==0)for(const d of [-1,1])for(const q of [-48,48]){const id=pick('tree');if(id)put(id,x+d*87,z+q,rand()*6.28,6,6,5+rand()*3,chunk);put((ix+iz)%2?'street_lamp_01':'street_lamp_02',x+d*89,z+q+12,d<0?0:Math.PI,1,1,4.6,chunk);}
 }
}
async function loadCore(){
 const gltf=await loader.loadAsync(new URL('./assets/bistro/BistroExterior.gltf',import.meta.url).href);
 core=gltf.scene;core.updateMatrixWorld(true);const box=new T.Box3().setFromObject(core),c=box.getCenter(new T.Vector3());core.position.set(-c.x,-.37,-c.z);world.add(core);const central=chunks.find(ch=>ch.x===0&&ch.z===0);if(central){central.chunk.visible=false;central.replaced=true;}core.updateMatrixWorld(true);
 core.traverse(o=>{if(!o.isMesh)return;o.castShadow=true;o.receiveShadow=true;const m=o.material;for(const v of [].concat(m)){if(v.normalMap)v.normalScale.set(.65,.65);v.roughness=Math.max(.35,v.roughness??.75);}
 o.geometry.computeBoundingBox();const b=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld),n=o.name+' '+m?.name;if(/road|street|pavement|ground|sidewalk/i.test(n))coreGround.push(o);else if(b.max.y>.45&&b.min.y<3&&b.max.y-b.min.y>.25&&!/leaf|leaves|grass|sky/i.test(n))coreWalls.push({o,b});});
}
function floor(x,z,base=0){if(!core||Math.abs(x)>100||Math.abs(z)>100)return 0;groundRay.set(new T.Vector3(x,base+3,z),down);groundRay.far=5;return groundRay.intersectObjects(coreGround,false)[0]?.point.y??0}
function blocked(x,z,r,from,dx,dz){if(Math.abs(x)>HALF-3||Math.abs(z)>HALF-3)return true;if(boxes.some(({box:b})=>x>b.min.x-r&&x<b.max.x+r&&z>b.min.z-r&&z<b.max.z+r))return true;
 if(core&&Math.abs(x)<100&&Math.abs(z)<100&&from){const len=Math.hypot(dx,dz);if(len>.00001){const dir=new T.Vector3(dx,0,dz).normalize();for(const h of [.3,1.25]){const p=new T.Vector3(from.x,floor(from.x,from.z)+h,from.z);groundRay.set(p,dir);groundRay.far=len+r;const list=coreWalls.filter(({b})=>p.x>=b.min.x-3&&p.x<=b.max.x+3&&p.z>=b.min.z-3&&p.z<=b.max.z+3&&p.y>=b.min.y-.1&&p.y<=b.max.y+.1).map(a=>a.o);if(groundRay.intersectObjects(list,false).length)return true}}}return false;}
function makeCar(){let id=pick('car');if(id){const t=templates.get(id);car=put(id,carPos.x,carPos.z,0,4.7,4.7,1.5,world);const length=Math.max(t.size.x,t.size.z);car.scale.setScalar(4.55/length);car.userData.offset=t.size.x>t.size.z?Math.PI/2:0;}else{car=new T.Group();const mat=new T.MeshStandardMaterial({color:0x344c61,roughness:.35,metalness:.5});let b=new T.Mesh(new T.BoxGeometry(1.85,.65,4.4),mat);b.position.y=.6;car.add(b);b=new T.Mesh(new T.BoxGeometry(1.65,.7,2.1),new T.MeshStandardMaterial({color:0x31434e,roughness:.2}));b.position.set(0,1.2,-.1);car.add(b);for(const x of [-.9,.9])for(const z of [-1.4,1.4]){let w=new T.Mesh(new T.CylinderGeometry(.34,.34,.22,20),new T.MeshStandardMaterial({color:0x161719}));w.rotation.z=Math.PI/2;w.position.set(x,.35,z);car.add(w)}world.add(car);}
 car.position.copy(carPos);car.rotation.y=carHeading+(car.userData.offset||0);}
const marker=new T.Mesh(new T.CylinderGeometry(2.6,2.6,.05,48),new T.MeshBasicMaterial({color:0xf7cf58,transparent:true,opacity:.65}));scene.add(marker);
function action(){if(paused)return;const t=target(),dist=Math.hypot(player.x-t[0],player.z-t[1]);if(dist<10){if(phase<2){phase++;message(phase===1?'Job gestartet. Fahre zur Abholung.':'Abholung erledigt. Fahre zum Ziel.');}else{cash+=jobs[job].pay;complete++;message('Auftrag erledigt: +€'+jobs[job].pay);job=(job+1)%jobs.length;phase=0;}jobHUD();return;}
 if(driving){const x=carPos.x+Math.cos(carHeading)*2.1,z=carPos.z-Math.sin(carHeading)*2.1;if(blocked(x,z,.35))return message('Hier kannst du nicht aussteigen.');driving=false;speed=0;player.set(x,floor(x,z)+1.72,z);yaw=carHeading;message('Zu Fuß');}
 else if(Math.hypot(player.x-carPos.x,player.z-carPos.z)<5){driving=true;speed=0;message('Fahrzeug gestartet');}else message('Nähern: Auto oder gelber Auftragsmarker');}
function save(){try{localStorage.setItem('westhafen-v1',JSON.stringify({player:player.toArray(),car:carPos.toArray(),carHeading,cash,job,phase,complete}));message('Spiel gespeichert')}catch{message('Speichern nicht möglich')}}
function restore(){try{const v=JSON.parse(localStorage.getItem('westhafen-v1'));if(!v)return;player.fromArray(v.player);carPos.fromArray(v.car);carHeading=v.carHeading;car.position.copy(carPos);car.rotation.y=carHeading+(car.userData.offset||0);cash=v.cash;job=v.job%jobs.length;phase=v.phase;complete=v.complete;driving=false;speed=0;}catch{}}
function menu(show){paused=show;$('menu').hidden=!show;keys.clear();jx=jy=0;}
$('play').onclick=()=>menu(false);$('continue').onclick=()=>{restore();menu(false)};$('pause').onclick=()=>menu(true);$('save').onclick=save;$('interact').onclick=action;$('camera').onclick=()=>{third=!third;message(third?'Außenkamera':'Innenkamera')};
const keys=new Set();let drag=null,jx=0,jy=0;
addEventListener('keydown',e=>{if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();if(!e.repeat){if(e.code==='KeyE')action();if(e.code==='KeyC')$('camera').click();if(e.code==='Escape')menu(!paused);}keys.add(e.code);});addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
const el=renderer.domElement;el.onpointerdown=e=>{drag=[e.clientX,e.clientY];el.setPointerCapture(e.pointerId)};el.onpointermove=e=>{if(!drag||paused)return;yaw-=(e.clientX-drag[0])*.0038;pitch=clamp(pitch-(e.clientY-drag[1])*.0038,-1.2,1.2);drag=[e.clientX,e.clientY]};el.onpointerup=el.onpointercancel=()=>drag=null;
const joy=$('joy');function joyMove(e){let b=joy.getBoundingClientRect();jx=clamp((e.clientX-b.left-58)/42,-1,1);jy=clamp((e.clientY-b.top-58)/42,-1,1);$('knob').style.transform='translate('+jx*32+'px,'+jy*32+'px)';}joy.onpointerdown=e=>{joy.setPointerCapture(e.pointerId);joyMove(e)};joy.onpointermove=e=>{if(joy.hasPointerCapture(e.pointerId))joyMove(e)};joy.onpointerup=joy.onpointercancel=()=>{jx=jy=0;$('knob').style.transform='none'};
function update(dt,f,r){if(driving){speed=clamp(speed+f*dt*9,-7,26);if(Math.abs(f)<.05)speed*=Math.pow(.86,dt*10);carHeading-=r*dt*clamp(Math.abs(speed)/5,.15,1.3)*Math.sign(speed||1);let dx=-Math.sin(carHeading)*speed*dt,dz=-Math.cos(carHeading)*speed*dt;if(!blocked(carPos.x+dx,carPos.z+dz,1.15,carPos,dx,dz)){carPos.x+=dx;carPos.z+=dz;}else speed=0;carPos.y=floor(carPos.x,carPos.z)+.05;player.set(carPos.x,carPos.y+1.35,carPos.z);car.position.copy(carPos);car.rotation.y=carHeading+(car.userData.offset||0);}
 else{const s=(keys.has('ShiftLeft')?7:4.5)*dt,dx=(Math.cos(yaw)*r-Math.sin(yaw)*f)*s,dz=(-Math.sin(yaw)*r-Math.cos(yaw)*f)*s;
 if(!blocked(player.x+dx,player.z+dz,.33,player,dx,dz)){player.x+=dx;player.z+=dz;}player.y=floor(player.x,player.z)+1.72;}}
function cameraUpdate(){if(driving||third){const a=driving?carHeading:yaw,d=driving?7:3.4;camera.position.set(player.x+Math.sin(a)*d,player.y+(driving?2.7:1.6),player.z+Math.cos(a)*d);camera.lookAt(player.x-Math.sin(a)*5,player.y+.2,player.z-Math.cos(a)*5);}else{camera.position.copy(player);camera.rotation.order='YXZ';camera.rotation.set(pitch,yaw,0)}}
function map(){const c=$('minimap').getContext('2d'),s=160/1400,xy=(x,z)=>[(x+700)*s,(z+700)*s];c.fillStyle='#283832';c.fillRect(0,0,160,160);c.strokeStyle='#9ca5a3';c.lineWidth=2;for(const r of roads){const a=(r+700)*s;c.beginPath();c.moveTo(a,0);c.lineTo(a,160);c.moveTo(0,a);c.lineTo(160,a);c.stroke()}c.fillStyle='#c9ac76';c.fillRect(69,69,22,22);for(const [p,col] of [[target(),'#ffd84a'],[[carPos.x,carPos.z],'#86bdff'],[[player.x,player.z],'#fff']]){c.beginPath();c.fillStyle=col;c.arc(...xy(...p),3,0,Math.PI*2);c.fill();}}
let shadowX=Infinity,shadowZ=Infinity,tick=0,last=performance.now();function render(t){const dt=Math.min(.05,(t-last)/1000);last=t;if(!paused){const f=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-jy,r=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)+jx;update(dt,clamp(f,-1,1),clamp(r,-1,1));cameraUpdate();}
 if(t-tick>200){tick=t;for(const ch of chunks)ch.chunk.visible=!ch.replaced&&Math.hypot(ch.x-player.x,ch.z-player.z)<(mobile?320:450);if(core)core.visible=Math.hypot(player.x,player.z)<280;const q=target();marker.position.set(q[0],.07,q[1]);jobHUD();map();if(t>noticeUntil)$('msg').textContent='';sun.position.set(player.x-65,90,player.z+35);sun.target.position.set(player.x,0,player.z);if(!mobile&&!testMode&&Math.hypot(player.x-shadowX,player.z-shadowZ)>20){shadowX=player.x;shadowZ=player.z;renderer.shadowMap.needsUpdate=true;}}renderer.render(scene,camera);}
addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()});
async function main(){manifest=await fetch(new URL('manifest.json',root)).then(r=>{if(!r.ok)throw Error('Asset manifest HTTP '+r.status);return r.json()});
 const proRoot=new URL('./assets/professional/',import.meta.url);
 try{professional=await fetch(new URL('manifest.json',proRoot)).then(r=>r.json());for(const m of professional.filter(m=>['street_lamp_01','street_lamp_02','painted_wooden_bench'].includes(m.id)))manifest.push({...m,base:proRoot.href,kind:'prop'});}catch(e){console.warn('Professional prop index:',e.message)}
 for(let i=0;i<manifest.length;i+=4){$('load').textContent='Lade Stadtmodelle '+Math.min(i+4,manifest.length)+'/'+manifest.length;await Promise.all(manifest.slice(i,i+4).map(loadAsset));}if([...templates.values()].filter(t=>['building','home','shop','tower'].includes(t.kind)).length<6)throw Error('Gebäudemodelle fehlen');
 await city();makeCar();
 try{const sky=await new RGBELoader().loadAsync(new URL('sky.hdr',root).href);sky.mapping=T.EquirectangularReflectionMapping;scene.environment=sky;scene.background=sky;scene.backgroundIntensity=.8;}catch{}
 // Large district is loaded on demand, so a mobile device can enter the game immediately.
 $('oldtown').onclick=()=>{if(core)return message('Altstadt geladen');if(corePromise)return message('Altstadt lädt bereits');message('Altstadt wird geladen (großes Modell)');corePromise=loadCore().then(()=>{renderer.shadowMap.needsUpdate=true;message('Altstadt ist verfügbar');}).catch(e=>{corePromise=null;message('Altstadt konnte nicht geladen werden: '+e.message);console.error(e)});};
 $('credits').innerHTML='<button id="closeCredit">Schließen</button><h2>Quellen</h2><p>Altstadtkern: Amazon Lumberyard Bistro (2017), CC BY 4.0, glTF conversion qian-o. Erweiterung, Anordnung und Spielmechanik: Westhafen. Gebäude und Props: Mint (CC0 laut Anbieter). Materialien/Himmel: Poly Haven (CC0). Einige Erweiterungsmodelle sind KI-generiert.</p><a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a><a href="https://github.com/qian-o/GLTF-Assets">Bistro source</a>'+manifest.map(m=>'<a href="'+m.source+'">'+m.id+'</a>').join('');$('closeCredit').onclick=()=>$('credits').hidden=true;$('creditBtn').onclick=()=>$('credits').hidden=false;
 for(const ch of chunks)ch.chunk.visible=Math.hypot(ch.x-player.x,ch.z-player.z)<(mobile?320:450);
 cameraUpdate();$('load').hidden=true;menu(true);ready=true;
 window.game={scene,camera,renderer,player,carPos,boxes,chunks,templates,loadCore:()=>corePromise??=(loadCore()),stop:()=>renderer.setAnimationLoop(null),view:(eye,look)=>{camera.position.fromArray(eye);camera.lookAt(...look);renderer.render(scene,camera)},test:()=>{paused=false;const a=player.clone();for(let i=0;i<20;i++)update(.05,1,0);const walked=player.distanceTo(a);player.set(carPos.x,1.72,carPos.z+2);action();const entered=driving;const before=carPos.clone();for(let i=0;i<80;i++)update(.05,1,0);const driven=carPos.distanceTo(before);driving=false;speed=0;player.set(100,1.72,18);phase=0;job=0;action();player.set(-100,1.72,300);action();player.set(500,1.72,-100);action();const earned=cash;save();player.set(104,1.72,2);carPos.set(104,.08,-12);car.position.copy(carPos);phase=0;job=0;cash=0;complete=0;return{walked,entered,driven,earned,blocks:chunks.length,buildings:boxes.length,types:templates.size,mapWidth:1400,core:!!core,professional:[...templates.keys()].filter(k=>['street_lamp_01','street_lamp_02','painted_wooden_bench'].includes(k)).length};}};
 if(!testMode)renderer.setAnimationLoop(render);else renderer.render(scene,camera);
}
main().catch(e=>{window.gameError=String(e);$('load').textContent='Start fehlgeschlagen: '+e.message;console.error(e)});
