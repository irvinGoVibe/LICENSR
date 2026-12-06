"use client";
import {MEDIA_BASE} from "@/lib/media";
import {useEffect,useRef,useState} from "react";
// small: the 112px mark above the home H1 (W15). Plays the approved mark intro once (4.3 s, under the WCAG 2.2.2 five-second limit) each time the hero enters view, then holds the last frame.
export function HeroMark({small=false}:{small?:boolean}){
 const [visible,setVisible]=useState(false);const [theme,setTheme]=useState<"light"|"dark"|null>(null);const box=useRef<HTMLDivElement>(null);const video=useRef<HTMLVideoElement>(null);
 useEffect(()=>{const reduced=matchMedia("(prefers-reduced-motion: reduce)");const update=()=>setTheme(reduced.matches?null:(document.documentElement.dataset.theme==="dark"?"dark":"light"));update();const observer=new MutationObserver(update);observer.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});reduced.addEventListener("change",update);return()=>{observer.disconnect();reduced.removeEventListener("change",update)}},[]);
 useEffect(()=>{const el=box.current;if(!el||!theme)return;const io=new IntersectionObserver(([entry])=>{const v=video.current;if(!v)return;if(entry.isIntersecting){setVisible(false);v.currentTime=0;void v.play().catch(()=>{})}else{v.pause()}},{threshold:0.5});io.observe(el);return()=>io.disconnect()},[theme]);
 return <div ref={box} className={`hero-mark${small?" hero-mark--small":""}`} aria-hidden="true">{theme&&<video ref={video} key={theme} className={visible?"hero-video-visible":"hero-video-poster"} onPlaying={()=>setVisible(true)} onEnded={()=>setVisible(true)} muted playsInline preload="metadata" poster={`${MEDIA_BASE}/site/video/hero-mark-${theme}-poster.webp`}><source src={`${MEDIA_BASE}/video/hero-mark-${theme}.mp4`} type="video/mp4"/></video>}</div>;
}
