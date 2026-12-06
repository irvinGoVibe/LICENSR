import {spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const port=9477, base='http://localhost:3429';
const proc=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,'--user-data-dir=/tmp/licensr-brand-qa','--hide-scrollbars','about:blank'],{stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let target;
try {
 for(let i=0;i<50&&!target;i++){try{target=(await (await fetch(`http://localhost:${port}/json`)).json()).find(p=>p.type==='page')}catch{} if(!target)await delay(200)}
 if(!target)throw Error('Chrome did not start');
 const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>ws.addEventListener('open',r));let id=0;const pending=new Map(),responses=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}if(m.method==='Network.responseReceived'&&m.params.response.url.startsWith(base))responses.push({status:m.params.response.status,url:m.params.response.url})});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,m=>m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result));ws.send(JSON.stringify({id:n,method,params}))});
 await send('Page.enable');await send('Network.enable');await send('Runtime.enable');
 const report=[];
 for(const [label,path] of [['brand','/brand'],['logobook','/brand-kit/logobook/index.html'],['brandbook','/brand-kit/brandbook/index.html']]) for(const w of [1440,390]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:900,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:base+path});await delay(1800);
  const value=(await send('Runtime.evaluate',{expression:'JSON.stringify({title:document.title,heading:document.querySelector("h1")?.innerText, width:document.documentElement.scrollWidth,viewport:innerWidth,broken:[...document.images].filter(x=>x.complete&&!x.naturalWidth).map(x=>x.src)})',returnByValue:true})).result.value;
  const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(`qa/brand/${label}-${w}.png`,Buffer.from(shot.data,'base64'));report.push({page:path,width:w,...JSON.parse(value)});
 }
 writeFileSync('qa/brand/browser-report.json',JSON.stringify({pages:report,responses},null,2));console.log(JSON.stringify({pages:report,errors:responses.filter(x=>x.status>=400)},null,2));ws.close();
} finally {proc.kill()}
