"use client";
import {useEffect,useRef,useState} from "react";
export function LogoConcreteBand(){
 const ref=useRef<HTMLDivElement>(null);const [state,setState]=useState<"static"|"pending"|"play">("static");
 useEffect(()=>{if(window.matchMedia("(prefers-reduced-motion: reduce)").matches||!ref.current)return;setState("pending");const io=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting&&e.intersectionRatio>=.3)){setState("play");io.disconnect()}},{threshold:.3});io.observe(ref.current);return()=>io.disconnect()},[]);
 return <div ref={ref} className="logo-concrete-band" data-route-state={state} role="img" aria-label="Licensr logo engraved in concrete"><div className="logo-route-neutral" aria-hidden="true"/><svg className="logo-route-overlay" viewBox="0 0 2400 1029" aria-hidden="true"><g transform="matrix(5.039294498770 0 0 5.039294498770 459.842822004919 260.015627812106)" fill="var(--accent)"><path d="M28 12h36a12 12 0 0 1 12 12v20h-8V24q0-6-4-6H28a3 3 0 0 1 0-6"/><path d="M66 44h14l-8 12Z"/></g></svg></div>;
}
