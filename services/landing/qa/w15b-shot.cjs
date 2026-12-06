/* W15b: screenshot one element of a page. node qa/w15b-shot.cjs <port> <route> <selector> <width> <theme> <out.png> */
const {spawn}=require('child_process');const fs=require('fs');const [port,route,sel,width,theme,out]=process.argv.slice(2);const debug=9522;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${debug}`,'--user-data-dir=/tmp/licensr-w15b-shot','--hide-scrollbars','about:blank'],{stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{let v;for(let i=0;i<80;i++){try{v=await(await fetch(`http://127.0.0.1:${debug}/json/version`)).json();break}catch{await wait(100)}}
const ws=new WebSocket(v.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const p=new Map();ws.onmessage=e=>{const x=JSON.parse(e.data);if(p.has(x.id)){const [ok,f]=p.get(x.id);p.delete(x.id);x.error?f(Error(JSON.stringify(x.error))):ok(x.result)}};
const cmd=(m,params={},s)=>new Promise((ok,f)=>{const id=++n;p.set(id,[ok,f]);ws.send(JSON.stringify({id,method:m,params,...s?{sessionId:s}:{}}))});
const {targetId}=await cmd('Target.createTarget',{url:'about:blank'});const {sessionId:s}=await cmd('Target.attachToTarget',{targetId,flatten:true});await cmd('Page.enable',{},s);
await cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},s);await cmd('Emulation.setDeviceMetricsOverride',{width:+width,height:900,deviceScaleFactor:1,mobile:+width<600},s);
await cmd('Page.navigate',{url:`http://127.0.0.1:${port}${route}`},s);await wait(900);
const r=await cmd('Runtime.evaluate',{expression:`document.documentElement.dataset.theme='${theme}';const e=document.querySelector(${JSON.stringify(sel)});const b=(e.closest('.band')||e).getBoundingClientRect();JSON.stringify({x:b.left,y:b.top+scrollY,w:b.width,h:b.height})`,returnByValue:true},s);await wait(300);
const b=JSON.parse(r.result.value);const shot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:b.x,y:b.y,width:b.w,height:b.h,scale:1}},s);fs.writeFileSync(out,Buffer.from(shot.data,'base64'));console.log(out,JSON.stringify(b));ws.close();chrome.kill();process.exit(0)})().catch(e=>{console.error(e);chrome.kill();process.exit(1)});
