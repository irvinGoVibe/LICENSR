"use client";
import {useEffect,useRef,useState,type CSSProperties} from "react";

export type SandboxGroup={id:string;title:string;text:string;rows:{agent:string;without:[number,number];with:[number,number];note?:string}[]};

const DURATION=900,STAGGER=90,THRESHOLD=.35;
const ease=(t:number)=>1-Math.pow(1-t,3);

// Two result cards on one subgrid, so the head, text, column key, agent rows and footnote line up across both cards.
// Scroll animation, once per page view: bars fill from 0 and numbers count up from 0 when the block is 35% in view.
// Server render, no JS and reduced motion: final values. Screen readers always get the final values (sr-only text);
// the moving digits are aria-hidden and sit over an invisible copy of the final value, so the width never changes.
export function SandboxResultsView({groups}:{groups:SandboxGroup[]}){
 const box=useRef<HTMLDivElement>(null);
 const [phase,setPhase]=useState<"static"|"armed"|"run">("static");
 const [clock,setClock]=useState(0);
 useEffect(()=>{const el=box.current;if(!el||typeof IntersectionObserver==="undefined"||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  setPhase("armed");const io=new IntersectionObserver(([entry])=>{if(entry.isIntersecting&&entry.intersectionRatio>=THRESHOLD){io.disconnect();setPhase("run")}},{threshold:[0,THRESHOLD]});io.observe(el);return()=>io.disconnect()},[]);
 useEffect(()=>{if(phase!=="run")return;const maxRows=Math.max(...groups.map(g=>g.rows.length));const total=DURATION+STAGGER*(maxRows-1);let raf=0;const start=performance.now();
  const tick=(now:number)=>{const t=now-start;setClock(Math.min(t,total));if(t<total)raf=requestAnimationFrame(tick)};raf=requestAnimationFrame(tick);
  // Fallback when frames are throttled (background tab): land on the final values anyway.
  const done=setTimeout(()=>{cancelAnimationFrame(raf);setClock(total)},total+150);return()=>{cancelAnimationFrame(raf);clearTimeout(done)}},[phase,groups]);
 const value=(final:number,ri:number)=>phase==="static"?final:phase==="armed"?0:Math.round(final*ease(Math.max(0,Math.min(1,(clock-ri*STAGGER)/DURATION))));
 const span=3+Math.max(...groups.map(g=>g.rows.length))+1;
 return <div ref={box} className="sandbox-results" data-phase={phase} style={{"--sr-span":span} as CSSProperties}>{groups.map(group=>{const notes=group.rows.filter(r=>r.note);
  return <section className="result-group" key={group.id} aria-labelledby={`${group.id}-title`}>
   <div className="result-head"><h3 id={`${group.id}-title`}>{group.title}</h3></div>
   <p className="result-text">{group.text}</p>
   <div className="result-key" aria-hidden="true"><span>Agent</span><span>Without guard</span><span>With guard</span></div>
   {group.rows.map((row,ri)=><div className="result-row" key={row.agent} style={{"--sr-delay":`${ri*STAGGER}ms`} as CSSProperties}><strong>{row.agent}</strong>
    {([row.without,row.with] as const).map(([passed,of],i)=>{const mark=i===1&&row.note?"*":"";
     return <div className={`result-value ${i?"guarded":""}`} key={i}>
      <span className="result-num"><span className="sr-only">{i?"With guard":"Without guard"}: {passed} of {of} sessions passed{mark?", see note":""}</span>
       <span className="result-num__vis" aria-hidden="true"><span className="result-num__ghost">{passed}/{of}{mark}</span><span className="result-num__live">{value(passed,ri)}/{of}{mark}</span></span></span>
      <span className="result-track" aria-hidden="true"><i style={{"--sr-fill":passed/of} as CSSProperties}/></span>
     </div>})}
   </div>)}
   {group.rows.length<span-4&&Array.from({length:span-4-group.rows.length},(_,k)=><div className="result-row result-row--empty" key={`e${k}`} aria-hidden="true"/>)}
   <p className="result-foot">{notes.map(r=><span key={r.agent}>* {r.note}</span>)}</p>
  </section>})}</div>;
}
