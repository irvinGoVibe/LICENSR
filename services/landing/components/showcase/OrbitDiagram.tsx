"use client";
import {useEffect,useRef,useState,type CSSProperties} from "react";
import {AnimatedMark,OrbitGlyph,OrbitShape} from "./marks";

// shape: node outline (agents, issuers, services; partners default to a rounded tile). glyph: line glyph name for a role node.
// logo: partner logo; mono is a one-colour file used as a CSS mask, filled with ink or, on the active node, orange (tonal: the
// file's luminance is the mask, so a multi-tone logo keeps its layers), color is the original-colour file shown on hover or
// keyboard focus (none: stays mono), label shows the name under a logo that has no lettering.
export type OrbitNode={id:string;label:string;caption:string;shape?:string;glyph?:string;logo?:{mono:string;color?:string;ratio:number;tonal?:boolean;label?:boolean}};
type Ring={id:string;name:string;rx:number;ry:number;angles:number[];nodes:OrbitNode[];period:number};

// Diagram space matches the CSS aspect ratio of .sc-orbit__stage (1200 x 640).
const W=1200,H=640,CX=W/2,CY=H/2,TILT=-12*Math.PI/180;
function point(rx:number,ry:number,deg:number){const a=deg*Math.PI/180;const x=rx*Math.cos(a),y=ry*Math.sin(a);return {x:CX+x*Math.cos(TILT)-y*Math.sin(TILT),y:CY+x*Math.sin(TILT)+y*Math.cos(TILT)}}
function place(rx:number,ry:number,deg:number){const p=point(rx,ry,deg);return {left:`${(p.x/W*100).toFixed(3)}%`,top:`${(p.y/H*100).toFixed(3)}%`}}
// Start angles are the static layout (kept for reduced motion). A ring turns as a whole, so the closest pair on one ring
// (113° apart inside, 52° outside) stays at least 230 diagram units apart at every angle.
// The rings are at least 112 units apart, so nodes on different rings cannot touch while a node is under 104 units wide;
// below that size (narrow tablets) the orbit stays still.
const MAX_NODE_UNITS=104;
// W15b: inner ring turns clockwise once in 70 s, outer ring counter-clockwise once in 105 s, linear. Transform only, one rAF loop.
// W15c: paused only while the pointer is over a node or a node has keyboard focus (the diagram keeps turning under the pointer
// elsewhere), while the section is off screen, on phones (list view) and with prefers-reduced-motion (static layout as before).
// W23: the centre mark (AnimatedMark) plays the logo intro once the mark is in view, rests on the final mark, replays every
// 10 s while in view (waits while a node is hovered or focused) and on click. Reduced motion and phones: the static mark.
const INTRO_MS=3400,REPLAY_MS=10000,FADE_MS=320;
function MarkIntro(){
 const btn=useRef<HTMLButtonElement>(null);const replay=useRef<()=>void>(()=>{});
 useEffect(()=>{const b=btn.current,svg=b?.querySelector<SVGSVGElement>(".am");if(!b||!svg)return;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");let timer=0,visible=false,lastStart=-Infinity;
  const start=()=>{svg.dataset.run="";void svg.getBoundingClientRect();svg.dataset.run="play";lastStart=performance.now();schedule(REPLAY_MS)};
  const run=(fade:boolean)=>{clearTimeout(timer);if(reduced.matches){delete svg.dataset.run;return}
   if(fade){svg.dataset.run="out";timer=window.setTimeout(start,FADE_MS)}else start()};
  const schedule=(ms:number)=>{clearTimeout(timer);timer=window.setTimeout(()=>{if(!visible)return;
   if(b.closest("[data-mark-paused]")){schedule(1500);return}run(true)},ms)};
  const arm=()=>{if(reduced.matches){clearTimeout(timer);delete svg.dataset.run}else if(lastStart<0||svg.dataset.run===undefined){svg.dataset.run="armed"}};
  arm();
  const io=new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(!visible){clearTimeout(timer);return}
   if(reduced.matches)return;const since=performance.now()-lastStart;
   if(since>=REPLAY_MS)run(lastStart>0&&svg.dataset.run!=="armed");else schedule(REPLAY_MS-since)},{threshold:.6});
  io.observe(b);replay.current=()=>{if(!reduced.matches)run(lastStart>0)};
  const onReduced=()=>{lastStart=-Infinity;arm();if(!reduced.matches&&visible)run(false)};reduced.addEventListener("change",onReduced);
  return()=>{clearTimeout(timer);io.disconnect();reduced.removeEventListener("change",onReduced)};
 },[]);
 return <button type="button" className="sc-orbit__mark" ref={btn} aria-label="Licensr mark: replay the animation" onClick={()=>replay.current()}><AnimatedMark id="orbit-mark"/></button>;
}
export function OrbitDiagram({roles,stack}:{roles:OrbitNode[];stack:OrbitNode[]}){
 const rings:Ring[]=[{id:"roles",name:"Roles",rx:300,ry:150,angles:[205,330,92],nodes:roles,period:70},{id:"stack",name:"Built on",rx:540,ry:262,angles:[160,248,18,300],nodes:stack,period:-105}];
 const all=[...roles,...stack];const [active,setActive]=useState(all[0].id);const current=all.find(n=>n.id===active)??all[0];
 const stage=useRef<HTMLDivElement>(null);
 useEffect(()=>{const el=stage.current;if(!el)return;
  const items=[...el.querySelectorAll<HTMLElement>(".sc-orbit__item")];
  const meta=rings.flatMap(r=>r.nodes.map((_,i)=>({r,a0:r.angles[i]??i*90})));
  const reduced=matchMedia("(prefers-reduced-motion: reduce)"),phone=matchMedia("(max-width:767px)");
  let scale=0,fits=false,onScreen=false,hover=false,focus=false,raf=0,last=0,turn=0;
  const clear=()=>{for(const it of items)it.style.transform=""};
  const draw=()=>{items.forEach((it,i)=>{const {r,a0}=meta[i];const p0=point(r.rx,r.ry,a0),p=point(r.rx,r.ry,a0+turn*360/r.period);it.style.transform=`translate3d(${((p.x-p0.x)*scale).toFixed(2)}px,${((p.y-p0.y)*scale).toFixed(2)}px,0) translate(-50%,-50%)`})};
  const frame=(t:number)=>{if(last)turn+=Math.min(t-last,100)/1000;last=t;draw();raf=requestAnimationFrame(frame)};
  const sync=()=>{const run=onScreen&&fits&&!hover&&!focus&&!reduced.matches&&!phone.matches;
   if(onScreen)el.dataset.live="";if(!onScreen||hover||focus)el.dataset.markPaused="";else delete el.dataset.markPaused;
   if(run&&!raf){last=0;raf=requestAnimationFrame(frame)}else if(!run&&raf){cancelAnimationFrame(raf);raf=0}
   if(reduced.matches||phone.matches||!fits)clear()};
  const ro=new ResizeObserver(()=>{scale=el.clientWidth/W;const node=el.querySelector<HTMLElement>(".sc-orbit__node");fits=!!node&&scale>0&&node.offsetWidth/scale<=MAX_NODE_UNITS;if(fits&&!reduced.matches&&!phone.matches)draw();sync()});ro.observe(el);
  const io=new IntersectionObserver(([e])=>{onScreen=e.isIntersecting;sync()});io.observe(el);
  const onNode=(t:EventTarget|null)=>t instanceof Element&&!!t.closest(".sc-orbit__node");
  const enter=(e:PointerEvent)=>{const h=onNode(e.target);if(h!==hover){hover=h;sync()}},leave=(e:PointerEvent)=>{const h=onNode(e.relatedTarget);if(h!==hover){hover=h;sync()}};
  const fin=(e:FocusEvent)=>{focus=onNode(e.target);sync()},fout=(e:FocusEvent)=>{focus=onNode(e.relatedTarget)&&el.contains(e.relatedTarget as Node);sync()};
  el.addEventListener("pointerover",enter);el.addEventListener("pointerout",leave);el.addEventListener("focusin",fin);el.addEventListener("focusout",fout);
  reduced.addEventListener("change",sync);phone.addEventListener("change",sync);
  return()=>{cancelAnimationFrame(raf);ro.disconnect();io.disconnect();el.removeEventListener("pointerover",enter);el.removeEventListener("pointerout",leave);el.removeEventListener("focusin",fin);el.removeEventListener("focusout",fout);reduced.removeEventListener("change",sync);phone.removeEventListener("change",sync)};
 },[]);
 return <div className="sc-orbit">
  <div className="sc-orbit__stage" ref={stage}>
   <svg className="sc-orbit__rings" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">{rings.map(r=><ellipse key={r.id} cx={CX} cy={CY} rx={r.rx} ry={r.ry} transform={`rotate(${TILT*180/Math.PI} ${CX} ${CY})`} vectorEffect="non-scaling-stroke"/>)}</svg>
   <MarkIntro/>
   {rings.map(r=><div className="sc-orbit__group" key={r.id}>
    <p className="sc-orbit__group-name" id={`orbit-${r.id}`}>{r.name}</p>
    <ul className="sc-orbit__list" aria-labelledby={`orbit-${r.id}`}>{r.nodes.map((n,i)=><li className="sc-orbit__item" key={n.id} style={place(r.rx,r.ry,r.angles[i]??i*90)} data-active={n.id===active||undefined}>
     <button type="button" className="sc-orbit__node" data-node={n.id} data-shape={n.shape??"tile"} aria-describedby={`orbit-cap-${n.id}`} onMouseEnter={()=>setActive(n.id)} onFocus={()=>setActive(n.id)} onClick={()=>setActive(n.id)}><OrbitShape kind={n.shape??"tile"} className="sc-orbit__shape"/>{n.logo?<>
      <span className="sc-orbit__logo" aria-hidden="true" data-tonal={n.logo.tonal||undefined} style={{"--logo":`url(${n.logo.mono})`,"--logo-ratio":n.logo.ratio} as CSSProperties}/>
      {n.logo.color&&<img className="sc-orbit__logo-color" src={n.logo.color} alt="" aria-hidden="true" width={Math.round(60*n.logo.ratio)} height={60} loading="lazy" decoding="async" style={{"--logo-ratio":n.logo.ratio} as CSSProperties}/>}
      {n.logo.label?<span className="sc-orbit__label" aria-hidden="true">{n.label}</span>:null}<span className="sr-only">{n.label}</span></>
     :<>{n.glyph&&<OrbitGlyph name={n.glyph} className="sc-orbit__glyph"/>}<span className="sc-orbit__label">{n.label}</span></>}</button>
     <span className="sc-orbit__item-caption" id={`orbit-cap-${n.id}`}>{n.caption}</span>
    </li>)}</ul>
   </div>)}
  </div>
  <p className="sc-orbit__caption" aria-hidden="true"><span className="sc-orbit__caption-label">{current.label}</span><span>{current.caption}</span></p>
 </div>;
}
