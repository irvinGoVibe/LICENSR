"use client";
import {MEDIA_BASE} from "@/lib/media";
import {useEffect,useRef,useState} from "react";
// Plays the approved logo-with-wordmark intro once (4.9 s, under the WCAG 2.2.2 five-second limit) each time it enters view, then holds the last frame.
// Same behaviour as HeroMark: theme-aware source, poster until playback starts, reduced motion keeps the poster only.
// replay: the box becomes a button that plays the intro again from the start (click, tap, Enter, Space). It renders as a button
// only with JS and without reduced motion, so there is never a button that does nothing.
export function LockupIntro({replay=false}:{replay?:boolean}){
 const [visible,setVisible]=useState(false);const [theme,setTheme]=useState<"light"|"dark"|null>(null);const box=useRef<HTMLDivElement&HTMLButtonElement>(null);const video=useRef<HTMLVideoElement>(null);
 useEffect(()=>{const reduced=matchMedia("(prefers-reduced-motion: reduce)");const update=()=>setTheme(reduced.matches?null:(document.documentElement.dataset.theme==="dark"?"dark":"light"));update();const observer=new MutationObserver(update);observer.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});reduced.addEventListener("change",update);return()=>{observer.disconnect();reduced.removeEventListener("change",update)}},[]);
 useEffect(()=>{const el=box.current;if(!el||!theme)return;const io=new IntersectionObserver(([entry])=>{const v=video.current;if(!v)return;if(entry.isIntersecting){setVisible(false);v.currentTime=0;void v.play().catch(()=>{})}else{v.pause()}},{threshold:0.5});io.observe(el);return()=>io.disconnect()},[theme]);
 const media=theme&&<video ref={video} key={theme} className={visible?"lockup-video-visible":"lockup-video-poster"} onPlaying={()=>setVisible(true)} onEnded={()=>setVisible(true)} muted playsInline preload="metadata" disablePictureInPicture disableRemotePlayback tabIndex={-1} aria-hidden="true" poster={`${MEDIA_BASE}/site/video/lockup-intro-${theme}-poster.webp`}><source src={`${MEDIA_BASE}/video/lockup-intro-${theme}.mp4`} type="video/mp4"/></video>;
 if(replay&&theme){const play=()=>{const v=video.current;if(!v)return;v.currentTime=0;void v.play().catch(()=>{})};
  return <button ref={box} type="button" className="lockup-replay" aria-label="Replay the Licensr logo animation" onClick={play}><span className="lockup-intro" aria-hidden="true">{media}</span></button>}
 return <div ref={box} className="lockup-intro" aria-hidden="true">{media}</div>;
}
