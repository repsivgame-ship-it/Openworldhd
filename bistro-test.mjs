import {chromium} from 'playwright';import fs from 'node:fs/promises';
await fs.mkdir('bistro-results',{recursive:true});
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1280,height:800}});page.on('pageerror',e=>console.log('PAGE_ERROR',String(e)));
try{await page.goto('http://127.0.0.1:8080/');await page.waitForFunction(()=>window.ready||window.failure,null,{timeout:240000});if(await page.evaluate(()=>window.failure))throw Error(await page.evaluate(()=>window.failure));
await page.evaluate(()=>window.freeze());const movement=await page.evaluate(()=>window.walkTest());console.log('MOVEMENT_TEST',JSON.stringify(movement));if(movement.delta<.35)throw Error('Walking did not move the player');await page.evaluate(()=>window.freeze());const info=await page.evaluate(()=>window.info);console.log('BISTRO_INFO',JSON.stringify(info));async function capture(name){const b=await page.evaluate(()=>document.querySelector('canvas').toDataURL('image/png').split(',')[1]);await fs.writeFile('bistro-results/'+name+'.png',Buffer.from(b,'base64'));}await capture('overview');
const spots=await page.evaluate(()=>window.sample());console.log('STREET_SPOTS',JSON.stringify(spots));
for(let i=0;i<Math.min(5,spots.length);i++){const p=spots[Math.floor(i*spots.length/Math.min(5,spots.length))];await page.evaluate(p=>window.view([p[0],p[1]+1.7,p[2]],[p[0]+12,p[1]+2,p[2]-10]),p);await capture('street-'+i);}
await fs.writeFile('bistro-results/metrics.json',JSON.stringify({info,spots,movement},null,2));
}finally{await browser.close()}