/* W15: overflow and heading checks on every route. Run against a fresh production server:
   [ROUTES=/,/proof] node qa/w15-check.cjs [port] > qa/screenshots/w15/check.json
   Per route, width and theme: document scrollWidth vs viewport, elements in main past the viewport edge,
   H1/H2 line counts and size, headings wider than their box, words split inside headings. */
const {spawn}=require('child_process');const port=process.argv[2]||'3415';const debug=9520;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${debug}`,'--user-data-dir=/tmp/licensr-w15-check','--hide-scrollbars','about:blank'],{stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const routes=process.env.ROUTES?process.env.ROUTES.split(','):['/','/how-it-works','/proof','/methodology','/about','/issuers','/agents','/acceptors','/pricing','/insights','/docs','/trust','/brand','/faq','/styleguide','/motion'];
const widths=[320,390,768,1024,1440];
const probe=`JSON.stringify((()=>{const vw=document.documentElement.clientWidth;const out=[];
for(const e of document.querySelectorAll('main *')){const b=e.getBoundingClientRect();if(!b.width||!b.height)continue;if(e.closest('.table-wrap,.site-section-index,[data-allow-overflow],.card__frame,.sc-marquee__viewport'))continue;const cs=getComputedStyle(e);if(cs.position==='fixed')continue;if(b.right>vw+1||b.left<-1){out.push((e.id?'#'+e.id:e.tagName.toLowerCase()+'.'+[...e.classList].join('.'))+' '+Math.round(b.left)+'..'+Math.round(b.right))}}
const heads=[...document.querySelectorAll('main h1, main h2')].map(h=>{const lh=parseFloat(getComputedStyle(h).lineHeight);const r=document.createRange();r.selectNodeContents(h);const rects=[...r.getClientRects()];const tops=[...new Set(rects.map(x=>Math.round(x.top)))];
 // split word: a text node whose rects span two lines inside one word
 let split=false;const tw=document.createTreeWalker(h,NodeFilter.SHOW_TEXT);let n;while(n=tw.nextNode()){const t=n.textContent;let i=0;for(const w of t.split(/(\\s+)/)){if(w.trim()&&w.length>1){const rr=document.createRange();rr.setStart(n,i);rr.setEnd(n,i+w.length);const ys=new Set([...rr.getClientRects()].map(x=>Math.round(x.top)));if(ys.size>1)split=true}i+=w.length}}
 return {tag:h.tagName,text:h.textContent.slice(0,48),size:getComputedStyle(h).fontSize,lines:Math.round(h.getBoundingClientRect().height/lh),overflow:h.scrollWidth>h.clientWidth+1,split,inSplit:!!h.closest('.section--split')}});
return {vw,scroll:document.documentElement.scrollWidth,outside:out.slice(0,12),heads}})())`;
(async()=>{let version;for(let i=0;i<80;i++){try{version=await(await fetch(`http://127.0.0.1:${debug}/json/version`)).json();break}catch{await wait(100)}}
const ws=new WebSocket(version.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const pending=new Map();
ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){const [ok,fail]=pending.get(x.id);pending.delete(x.id);x.error?fail(Error(JSON.stringify(x.error))):ok(x.result)}};
const cmd=(method,params={},sessionId)=>new Promise((ok,fail)=>{const id=++n;pending.set(id,[ok,fail]);ws.send(JSON.stringify({id,method,params,...sessionId?{sessionId}:{}}))});
const {targetId}=await cmd('Target.createTarget',{url:'about:blank'});const {sessionId:s}=await cmd('Target.attachToTarget',{targetId,flatten:true});await cmd('Page.enable',{},s);await cmd('Runtime.enable',{},s);
await cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},s);
const report={port,results:[],problems:[]};
for(const theme of ['light','dark'])for(const w of widths){await cmd('Emulation.setDeviceMetricsOverride',{width:w,height:900,deviceScaleFactor:1,mobile:w<600},s);
 for(const route of routes){await cmd('Page.navigate',{url:`http://127.0.0.1:${port}${route}`},s);await wait(700);await cmd('Runtime.evaluate',{expression:`document.documentElement.dataset.theme='${theme}'`},s);await wait(100);
  const r=JSON.parse((await cmd('Runtime.evaluate',{expression:probe,returnByValue:true},s)).result.value);r.route=route;r.width=w;r.theme=theme;report.results.push(r);
  if(r.scroll>r.vw)report.problems.push(`${theme} ${w} ${route}: scrollWidth ${r.scroll} > ${r.vw}`);
  for(const o of r.outside)report.problems.push(`${theme} ${w} ${route}: outside ${o}`);
  for(const h of r.heads){if(h.overflow)report.problems.push(`${theme} ${w} ${route}: ${h.tag} wider than box "${h.text}"`);if(h.split)report.problems.push(`${theme} ${w} ${route}: ${h.tag} word split "${h.text}"`);
   if(theme==='light'&&h.tag==='H2'&&!route.match(/brand|styleguide|motion/)&&(h.lines>(h.inSplit?3:2)))report.problems.push(`${w} ${route}: H2 ${h.lines} lines${h.inSplit?' (split)':''} "${h.text}"`)}}}
console.log(JSON.stringify(report,null,1));ws.close();chrome.kill();process.exit(0)})().catch(e=>{console.error(e);chrome.kill();process.exit(1)});
