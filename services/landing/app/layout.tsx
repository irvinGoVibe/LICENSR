import { StandardSiteChrome } from "@/components/nav/StandardSiteChrome";
import {MEDIA_BASE} from "@/lib/media";
import type {Metadata} from "next";import {Inter} from "next/font/google";import {preload} from "react-dom";import {Header,Footer} from "@/components/Layout";import "@/styles/tokens.css";import "@/styles/global.css";import "@/styles/cards.css";import "@/styles/showcase.css";
import "@/styles/nav.css";
import {siteOrigin} from "@/lib/metadata";import {MotionRoot} from "@/components/motion/MotionRoot";import {RouteTransition} from "@/components/motion/RouteTransition";
// W15 section standard: loaded last so it settles the earlier layers (SITE-RULES §8).
import "@/styles/sections.css";
// Inter comes from next/font/google (self-hosted at build, latin + cyrillic); CSS uses "Inter Arrows",var(--font-inter):
// Google's subsets drop the arrows (→ ↗ ↻), so a 9 KB Inter subset of U+2190-21FF comes from the Blob store first. Mona Sans stays the
// exact variable file (wght + opsz axes; Google's Mona Sans has no opsz) from the Blob store, see styles/global.css.
const inter=Inter({subsets:["latin","cyrillic"],axes:["opsz"],display:"swap",variable:"--font-inter"});
const origin=siteOrigin;
export const metadata:Metadata={...(origin?{metadataBase:new URL(origin)}:{}),title:{default:"Licensr | Certification for AI agents",template:"%s"},description:"Licensr assesses AI agents against an accredited issuer's methodology. The issuer signs an Agent Certificate on Base that any service can check.",openGraph:{type:"website",siteName:"Licensr",images:[{url:`${MEDIA_BASE}/site/images/og-base.webp`,width:1200,height:630}]},twitter:{card:"summary_large_image",images:[`${MEDIA_BASE}/site/images/og-base.webp`]}};
const themeScript=`try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark')t='light';document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='light'}`;
const jsonld={"@context":"https://schema.org","@type":"Organization",name:"Licensr",...(origin?{url:origin,logo:`${origin}/brand/licensr-logo-horizontal-color-light-rgb.svg`}:{}),parentOrganization:{"@type":"Organization",name:"EvalLens",url:"https://www.evallens.io/"},sameAs:["https://github.com/irvinGoVibe/LICENSR"]};
export default function RootLayout({children}:{children:React.ReactNode}){preload(`${MEDIA_BASE}/site/fonts/mona-latin.woff2`,{as:"font",type:"font/woff2",crossOrigin:"anonymous"});return <html lang="en" className={inter.variable} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeScript}}/><script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(jsonld)}}/></head><body><MotionRoot/><a href="#main" className="skip">Skip to content</a><StandardSiteChrome><Header/></StandardSiteChrome><main id="main"><RouteTransition>{children}</RouteTransition></main><StandardSiteChrome><Footer/></StandardSiteChrome></body></html>}
