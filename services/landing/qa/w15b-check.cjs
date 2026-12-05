/* W15b: home hero fits the first viewport. Run against a production server:
   node qa/w15b-check.cjs [port] [tag] > qa/screenshots/w15b/check.json
   Per size and theme: viewport screenshot, header bottom, hero band bottom, next band top, passport box,
   lockup box, document scrollWidth, elements in the hero past the viewport edge. */
const {spawn}=require('child_process');const fs=require('fs');const port=process.argv[2]||'3416';const tag=process.argv[3]||'';const debug=9521;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${debug}`,'--user-data-dir=/tmp/licensr-w15b-check','--hide-scrollbars','about:blank'],{stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const sizes=process.env.SIZES?process.env.SIZES.split(',').map(s=>s.split('x').map(Number)):[[1440,900],[1280,800],[1078,880],[1024,768],[390,844]];
const probe=`JSON.stringify((()=>{const vw=document.documentElement.clientWidth,vh=innerHeight;const r=e=>{if(!e)return null;const b=e.getBoundingClientRect();return {l:Math.round(b.left),t:+b.top.toFixed(2),r:Math.round(b.right),b:+b.bottom.toFixed(2),w:Math.round(b.width),h:Math.round(b.height)}};
const hero=document.querySelector('#hero');const band=hero.closest('.band')||hero;const next=band.nextElementSibling;const out=[];
for(const e of hero.querySelectorAll('*')){const b=e.getBoundingClientRect();if(!b.width||!b.height)continue;if(b.right>vw+1||b.left<-1)out.push(e.tagName.toLowerCase()+'.'+[...e.classList].join('.')+' '+Math.round(b.left)+'..'+Math.round(b.right))}
const hidden=[...hero.querySelectorAll('.passport-foot>span,.passport-foot>small,.passport-fields>div')].filter(e=>getComputedStyle(e).display==='none').map(e=>e.querySelector('dt')?.textContent||e.tagName.toLowerCase());
return {vw,vh,scroll:document.documentElement.scrollWidth,header:r(document.querySelector('.site-header')),hero:r(hero),band:r(band),nextTop:next?Math.round(next.getBoundingClientRect().top):null,lockup:r(hero.querySelector('.lockup-intro')),h1:r(hero.querySelector('h1')),h1Size:getComputedStyle(hero.querySelector('h1')).fontSize,actions:r(hero.querySelector('.actions')),passport:r(hero.querySelector('.passport')),outside:out.slice(0,10),hidden}})())`;
(async()=>{let version;for(let i=0;i<80;i++){try{version=await(await fetch(`http://127.0.0.1:${debug}/json/version`)).json();break}catch{await wait(100)}}
const ws=new WebSocket(version.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const pending=new Map();
ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){const [ok,fail]=pending.get(x.id);pending.delete(x.id);x.error?fail(Error(JSON.stringify(x.error))):ok(x.result)}};
const cmd=(method,params={},sessionId)=>new Promise((ok,fail)=>{const id=++n;pending.set(id,[ok,fail]);ws.send(JSON.stringify({id,method,params,...sessionId?{sessionId}:{}}))});
const {targetId}=await cmd('Target.createTarget',{url:'about:blank'});const {sessionId:s}=await cmd('Target.attachToTarget',{targetId,flatten:true});await cmd('Page.enable',{},s);await cmd('Runtime.enable',{},s);
await cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},s);
const report={port,results:[],problems:[]};
for(const theme of ['light','dark'])for(const [w,h] of sizes){await cmd('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<600},s);
 await cmd('Page.navigate',{url:`http://127.0.0.1:${port}/`},s);await wait(900);await cmd('Runtime.evaluate',{expression:`document.documentElement.dataset.theme='${theme}';scrollTo(0,0)`},s);await wait(300);
 const r=JSON.parse((await cmd('Runtime.evaluate',{expression:probe,returnByValue:true},s)).result.value);r.size=`${w}x${h}`;r.theme=theme;report.results.push(r);
 const shot=await cmd('Page.captureScreenshot',{format:'png'},s);fs.writeFileSync(`qa/screenshots/w15b/home-fold-${w}x${h}-${theme}${tag}.png`,Buffer.from(shot.data,'base64'));
 if(r.scroll>r.vw)report.problems.push(`${theme} ${r.size}: scrollWidth ${r.scroll} > ${r.vw}`);
 for(const o of r.outside)report.problems.push(`${theme} ${r.size}: outside ${o}`);
 if(w>600&&r.band.b>h)report.problems.push(`${theme} ${r.size}: hero band bottom ${r.band.b} > ${h}`);
 if(r.passport&&r.passport.r>r.vw)report.problems.push(`${theme} ${r.size}: passport right ${r.passport.r} > ${r.vw}`)}
console.log(JSON.stringify(report,null,1));ws.close();chrome.kill();process.exit(0)})().catch(e=>{console.error(e);chrome.kill();process.exit(1)});
