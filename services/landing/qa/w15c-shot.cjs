/* W15c: scripted screenshots and probes against a running production server (headless Chrome over CDP).
   node qa/w15c-shot.cjs <port> <steps.json>
   steps: [{w,h,theme?,reduced?,nav?:path,js?:expr (before hover and wait),js2?:expr (after them),wait?:ms,shot?:file,sel?:css (clip to element),pad?,scale?,hover?:css,log?:label}]
   theme defaults to light, reduced to false; nav reloads the page; js runs in the page (its value is printed with log). */
const {spawn}=require('child_process');const fs=require('fs');const path=require('path');
const port=process.argv[2]||'3417';const steps=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));const debug=9531;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${debug}`,'--user-data-dir=/tmp/licensr-w15c-shot','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{let version;for(let i=0;i<80;i++){try{version=await(await fetch(`http://127.0.0.1:${debug}/json/version`)).json();break}catch{await wait(100)}}
const ws=new WebSocket(version.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const pending=new Map();
ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){const [ok,fail]=pending.get(x.id);pending.delete(x.id);x.error?fail(Error(JSON.stringify(x.error))):ok(x.result)}};
const cmd=(method,params={},sessionId)=>new Promise((ok,fail)=>{const id=++n;pending.set(id,[ok,fail]);ws.send(JSON.stringify({id,method,params,...sessionId?{sessionId}:{}}))});
const {targetId}=await cmd('Target.createTarget',{url:'about:blank'});const {sessionId:s}=await cmd('Target.attachToTarget',{targetId,flatten:true});await cmd('Page.enable',{},s);await cmd('Runtime.enable',{},s);
const ev=async expr=>{const r=await cmd('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true},s);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
let cur={};
for(const st of steps){
 const w=st.w??cur.w??1440,h=st.h??cur.h??900,theme=st.theme??cur.theme??'light',reduced=st.reduced??cur.reduced??false;
 if(w!==cur.w||h!==cur.h)await cmd('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:st.dpr||1,mobile:w<600},s);
 if(reduced!==cur.reduced)await cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'}]},s);
 cur={w,h,theme,reduced};
 if(st.nav){await cmd('Page.navigate',{url:`http://127.0.0.1:${port}${st.nav}`},s);await wait(1200);await ev(`document.fonts.ready.then(()=>{document.documentElement.style.scrollBehavior='auto';return 1})`)}
 await ev(`document.documentElement.dataset.theme='${theme}'`);
 if(st.js!==undefined){const v=await ev(st.js);if(st.log)console.log(st.log,JSON.stringify(v))}
 if(st.hover){const p=await ev(`(()=>{const b=document.querySelector(${JSON.stringify(st.hover)}).getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`);await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:p[0],y:p[1]},s)}
 if(st.wait)await wait(st.wait);
 if(st.js2!==undefined){const v=await ev(st.js2);if(st.log)console.log(st.log,JSON.stringify(v))}
 if(st.shot){let clip;if(st.sel){const b=await ev(`(()=>{const b=document.querySelector(${JSON.stringify(st.sel)}).getBoundingClientRect();return {x:b.left+scrollX,y:b.top+scrollY,width:b.width,height:b.height}})()`);const pad=st.pad||0;clip={x:Math.max(0,b.x-pad),y:Math.max(0,b.y-pad),width:b.width+2*pad,height:b.height+2*pad,scale:st.scale||1}}
  const shot=await cmd('Page.captureScreenshot',{format:'png',...clip?{clip,captureBeyondViewport:!!st.beyond}:{}},s);fs.mkdirSync(path.dirname(st.shot),{recursive:true});fs.writeFileSync(st.shot,Buffer.from(shot.data,'base64'));console.log('shot',st.shot)}
}
ws.close();chrome.kill();process.exit(0)})().catch(e=>{console.error(e);chrome.kill();process.exit(1)});
