"use client";
import {useEffect} from "react";
import {usePathname} from "next/navigation";
// W15d: the heading block of a split section stays pinned while the content scrolls (CSS, sections.css §5).
// A pinned block taller than the space under the sticky header would hide its own end, so it gets .no-sticky.
export function StickySplitGuard(){
 const path=usePathname();
 useEffect(()=>{
  const check=()=>{const header=parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--site-header-height"))||88;const room=innerHeight-header-48;
   for(const el of document.querySelectorAll<HTMLElement>(".section.section--split>:first-child"))el.classList.toggle("no-sticky",el.offsetHeight>room)};
  check();const ro=new ResizeObserver(check);ro.observe(document.body);addEventListener("resize",check);
  return()=>{ro.disconnect();removeEventListener("resize",check)};
 },[path]);
 return null;
}
