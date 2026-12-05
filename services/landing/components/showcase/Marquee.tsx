"use client";
import {useEffect,useState} from "react";
import {StarOutline} from "./marks";

const PHRASES=["Methodology","Assessment","Certificate","Checked on Base"];

function Group({hidden}:{hidden?:boolean}){
 return <div className="sc-marquee__group" aria-hidden={hidden||undefined}>{PHRASES.map(p=><span className="sc-marquee__item" key={p}><span className="sc-marquee__text">{p}</span><StarOutline className="sc-marquee__star"/></span>)}</div>;
}

// Midlife-style divider. The loop moves only with JS (data-ready), so without JS and under
// prefers-reduced-motion the line is static. WCAG 2.2.2: hover pauses, the button pauses and plays.
export function Marquee(){
 const [ready,setReady]=useState(false);const [paused,setPaused]=useState(false);
 useEffect(()=>setReady(true),[]);
 return <div className="band sc-marquee" data-ready={ready||undefined} data-paused={paused||undefined}>
  <p className="sr-only">{PHRASES.join(". ")}.</p>
  <div className="sc-marquee__viewport" aria-hidden="true">
   <div className="sc-marquee__track"><Group/><Group hidden/></div>
  </div>
  {ready&&<button type="button" className="sc-marquee__toggle" aria-pressed={paused} onClick={()=>setPaused(v=>!v)}>
   <span aria-hidden="true" className={`sc-marquee__icon ${paused?"is-play":"is-pause"}`}/>
   <span>{paused?"Play":"Pause"}</span><span className="sr-only"> moving text</span>
  </button>}
 </div>;
}
