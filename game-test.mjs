import {chromium} from 'playwright';import fs from 'node:fs/promises';
await fs.mkdir('game-results',{recursive:true});
const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await b.newPage({viewport:{width:1280,height:800}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
try{
 await page.goto('http://127.0.0.1:8080/');await page.waitForFunction(()=>window.game||window.gameError,null,{timeout:300000});
 if(await page.evaluate(()=>window.gameError))throw Error(await page.evaluate(()=>window.gameError));
 await page.evaluate(()=>window.game.stop());
 const m=await page.evaluate(()=>window.game.test());console.log('GAME_METRICS',JSON.stringify(m));
 await fs.writeFile('game-results/metrics.json',JSON.stringify(m,null,2));
 if(m.walked<1||!m.entered||m.driven<15||m.earned!==120||m.buildings<150||!m.core)throw Error('Game acceptance test failed');
 await page.evaluate(()=>{document.querySelector('#menu').hidden=true;});
 for(const [name,eye,look] of [['01-old-town',[-43.437,1.72,0],[-31.437,1.8,-10]],['02-main-road',[104,1.72,16],[104,2,-80]],['03-city-overview',[500,420,520],[0,0,0]],['04-residential',[300,2,480],[340,3,420]]]){
 const data=await page.evaluate(({eye,look})=>{const g=window.game;for(const c of g.chunks)c.chunk.visible=Math.hypot(c.x-eye[0],c.z-eye[2])<600||eye[1]>100;g.view(eye,look);return g.renderer.domElement.toDataURL('image/jpeg',.86).split(',')[1]},{eye,look});await fs.writeFile('game-results/'+name+'.jpg',Buffer.from(data,'base64'));
 }
}finally{await fs.writeFile('game-results/browser-errors.txt',errors.join('\n'));await b.close()}
