/* W15b: orbit motion check at 1440. node qa/w15b-orbit.cjs [port]
   Two screenshots 4 s apart with motion on, one with reduced motion; 10 s of samples for node spacing and long tasks;
   pause on hover and when the section is off screen. */
const {spawn}=require('child_process');const fs=require('fs');const port=process.argv[2]||'3416';const debug=9523;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${debug}`,'--user-data-dir=/tmp/licensr-w15b-orbit','--hide-scrollbars','about:blank'],{stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{let v;for(let i=0;i<80;i++){try{v=await(await fetch(`http://127.0.0.1:${debug}/json/version`)).json();break}catch{await wait(100)}}
const ws=new WebSocket(v.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const p=new Map();ws.onmessage=e=>{const x=JSON.parse(e.data);if(p.has(x.id)){const [ok,f]=p.get(x.id);p.delete(x.id);x.error?f(Error(JSON.stringify(x.error))):ok(x.result)}};
const cmd=(m,params={},s)=>new Promise((ok,f)=>{const id=++n;p.set(id,[ok,f]);ws.send(JSON.stringify({id,method:m,params,...s?{sessionId:s}:{}}))});
const {targetId}=await cmd('Target.createTarget',{url:'about:blank'});const {sessionId:s}=await cmd('Target.attachToTarget',{targetId,flatten:true});await cmd('Page.enable',{},s);
const ev=async e=>(await cmd('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true},s)).result.value;
const out={};const shot=async name=>{const b=JSON.parse(await ev(`(()=>{const b=document.querySelector('.sc-orbit').getBoundingClientRect();return JSON.stringify({x:b.left,y:b.top+scrollY,w:b.width,h:b.height})})()`));const r=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:b.x,y:b.y,width:b.w,height:b.h,scale:1}},s);fs.writeFileSync(`qa/screenshots/w15b/${name}.png`,Buffer.from(r.data,'base64'))};
const tf=()=>ev(`JSON.stringify([...document.querySelectorAll('.sc-orbit__item')].map(e=>e.style.transform.slice(0,40)))`);
await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false},s);
await cmd('Page.navigate',{url:`http://127.0.0.1:${port}/`},s);await wait(1200);
await ev(`document.querySelector('#ecosystem').scrollIntoView({block:'center'});new Promise(r=>setTimeout(r,800))`);
await shot('orbit-1440-motion-a');out.a=await tf();await wait(4000);await shot('orbit-1440-motion-b');out.b=await tf();out.moved=out.a!==out.b;
out.sample=JSON.parse(await ev(`new Promise(res=>{const lt=[];const po=new PerformanceObserver(l=>lt.push(...l.getEntries().map(e=>Math.round(e.duration))));po.observe({type:'longtask'});
 const stage=document.querySelector('.sc-orbit__stage');const mark=document.querySelector('.sc-orbit__mark').getBoundingClientRect();const mc={x:mark.left+mark.width/2,y:mark.top+mark.height/2};let minNode=1e9,minMark=1e9,frames=0;const t0=performance.now();
 let last=t0;const fr=()=>{frames++;if(performance.now()-t0<10000)requestAnimationFrame(fr)};requestAnimationFrame(fr);
 const id=setInterval(()=>{const b=[...document.querySelectorAll('.sc-orbit__node')].map(e=>e.getBoundingClientRect());const c=b.map(r=>({x:r.left+r.width/2,y:r.top+r.height/2,d:r.width}));
  for(let i=0;i<c.length;i++){minMark=Math.min(minMark,Math.hypot(c[i].x-mc.x,c[i].y-mc.y)-c[i].d/2-mark.width/2);for(let j=i+1;j<c.length;j++)minNode=Math.min(minNode,Math.hypot(c[i].x-c[j].x,c[i].y-c[j].y)-c[i].d/2-c[j].d/2)}},100);
 setTimeout(()=>{clearInterval(id);po.disconnect();res(JSON.stringify({longTasks:lt,frames,minGapBetweenNodesPx:Math.round(minNode),minGapNodeToMarkPx:Math.round(minMark)}))},10000)})`));
const st=JSON.parse(await ev(`(()=>{const b=document.querySelector('.sc-orbit__stage').getBoundingClientRect();return JSON.stringify({x:b.left+20,y:b.top+20})})()`));
await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:st.x,y:st.y},s);await wait(300);const h1=await tf();await wait(2000);out.pausedOnHover=h1===await tf();
await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:5,y:5},s);await ev(`scrollTo(0,0);new Promise(r=>setTimeout(r,300))`);await wait(300);const o1=await tf();await wait(2000);out.pausedOffScreen=o1===await tf();
await cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},s);await cmd('Page.navigate',{url:`http://127.0.0.1:${port}/`},s);await wait(1200);
await ev(`document.querySelector('#ecosystem').scrollIntoView({block:'center'});new Promise(r=>setTimeout(r,1500))`);await shot('orbit-1440-reduced');out.reduced=await tf();
console.log(JSON.stringify(out,null,1));ws.close();chrome.kill();process.exit(0)})().catch(e=>{console.error(e);chrome.kill();process.exit(1)});
