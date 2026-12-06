"use client";
import {useEffect,useRef,useState} from "react";

type State="static"|"hidden"|"shown";

// "Certified." across the full content width. CSS sets a container-query fallback size;
// after fonts load the size is measured so the word fills the width without overflow.
// The rise plays once on entry; no JS or reduced motion keeps it static and visible.
export function BigWord(){
 const box=useRef<HTMLDivElement>(null);const line=useRef<HTMLParagraphElement>(null);const word=useRef<HTMLSpanElement>(null);const [state,setState]=useState<State>("static");
 useEffect(()=>{
  const el=box.current,ln=line.current,w=word.current;if(!el||!ln||!w)return;
  const fit=()=>{w.style.fontSize="";const avail=ln.clientWidth;const base=parseFloat(getComputedStyle(w).fontSize);const used=w.scrollWidth;if(avail>0&&used>0)w.style.fontSize=`${Math.floor(base*avail/used*0.995*100)/100}px`};
  let alive=true;const ro=new ResizeObserver(()=>fit());ro.observe(ln);if(document.fonts?.ready)document.fonts.ready.then(()=>{if(alive)fit()});else fit();
  let io:IntersectionObserver|undefined;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(!reduced&&"IntersectionObserver" in window&&el.getBoundingClientRect().top>innerHeight){
   setState("hidden");
   io=new IntersectionObserver(([e])=>{if(e.isIntersecting){setState("shown");io?.disconnect()}},{threshold:0.35});io.observe(el);
  }
  return()=>{alive=false;ro.disconnect();io?.disconnect()};
 },[]);
 return <div className="band sc-bigword">
  <div className="sc-bigword__inner" ref={box} data-state={state}>
   <p className="sc-bigword__line" ref={line}><span className="sc-bigword__word" ref={word}>Certified<span className="sc-bigword__dot">.</span></span></p>
  </div>
 </div>;
}
