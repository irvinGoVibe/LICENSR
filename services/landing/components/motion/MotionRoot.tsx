/*
 * Mount once, as the first child of <body> in app/layout.tsx.
 * 1. Inline script (runs before the header and hero are parsed, so no flash):
 *    - html.m-js enables the hidden "before" states in motion.css;
 *      a 3s failsafe removes it if the client bundle never hydrates;
 *    - data-m-intro="play" on <html> for the logo intro: full load of "/" only,
 *      once per session (sessionStorage, guarded by try/catch), skipped under reduced motion.
 * 2. <MotionObserver/>: the one client component with IntersectionObserver triggers.
 */
import "@/styles/motion.css";
import {MotionObserver} from "./MotionObserver";

export const LOGO_INTRO_KEY = "licensr:logo-intro";

const boot = `(function(){var d=document.documentElement;d.classList.add('m-js');setTimeout(function(){if(!d.classList.contains('m-ready'))d.classList.remove('m-js')},3000);try{if(location.pathname==='/'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&!sessionStorage.getItem('${LOGO_INTRO_KEY}')){sessionStorage.setItem('${LOGO_INTRO_KEY}','1');d.setAttribute('data-m-intro','play')}}catch(e){}})()`;

export function MotionRoot() {
  return (
    <>
      <script dangerouslySetInnerHTML={{__html: boot}} />
      <MotionObserver />
    </>
  );
}
