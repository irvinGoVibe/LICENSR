"use client";
import {useEffect,useState} from "react";
export function HeroMark(){
 const [theme,setTheme]=useState<"light"|"dark"|null>(null);
 useEffect(()=>{const reduced=matchMedia("(prefers-reduced-motion: reduce)");const update=()=>setTheme(reduced.matches?null:(document.documentElement.dataset.theme==="dark"?"dark":"light"));update();const observer=new MutationObserver(update);observer.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});reduced.addEventListener("change",update);return()=>{observer.disconnect();reduced.removeEventListener("change",update)}},[]);
 return <div className="hero-mark" aria-hidden="true">{theme&&<video key={theme} muted autoPlay loop playsInline preload="metadata" poster={`/video/hero-mark-${theme}-poster.webp`}><source src={`/video/hero-mark-${theme}.mp4`} type="video/mp4"/></video>}</div>;
}
