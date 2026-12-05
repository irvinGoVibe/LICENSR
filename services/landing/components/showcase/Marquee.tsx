"use client";
import {useEffect,useRef,useState} from "react";
import {StarOutline} from "./marks";

const PHRASES=["Methodology","Assessment","Certificate","Checked on Base"];

function Group({hidden}:{hidden?:boolean}){
 return <div className="sc-marquee__group" aria-hidden={hidden||undefined}>{PHRASES.map(p=><span className="sc-marquee__item" key={p}><span className="sc-marquee__text">{p}</span><StarOutline className="sc-marquee__star"/></span>)}</div>;
}

// Midlife-style divider. The loop moves only with JS (data-ready), so without JS and under
// prefers-reduced-motion the line is static. Hover and keyboard focus inside pause it; it stops while off screen.
// W15c (owner): no pause button.
export function Marquee(){
 const [ready,setReady]=useState(false);const [offscreen,setOffscreen]=useState(false);const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{setReady(true);const el=box.current;if(!el)return;const io=new IntersectionObserver(([entry])=>setOffscreen(!entry.isIntersecting));io.observe(el);return()=>io.disconnect()},[]);
 return <div ref={box} className="band ink-band sc-marquee" data-ready={ready||undefined} data-offscreen={offscreen||undefined}>
  <p className="sr-only">{PHRASES.join(". ")}.</p>
  <div className="sc-marquee__viewport" aria-hidden="true">
   <div className="sc-marquee__track"><Group/><Group hidden/></div>
  </div>
 </div>;
}
