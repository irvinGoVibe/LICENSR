import {MEDIA_BASE} from "@/lib/media";
import {Band,Section,SectionHead} from "@/components";
import {OrbitDiagram,type OrbitNode} from "./OrbitDiagram";

// Partner logos: official files from the pitch deck, served from the Blob store (site/images/partners); no other partners. Base: the Base
// Square cut from base_mark_*.svg (the full wordmark reads as blocks at node size). x402: the wordmark for dark fields (the
// section is an ink band in both themes). EAS and Base have no lettering, so their tiles show the name.
// Captions reuse existing site copy (home audiences, roles intro, proof and acceptors pages).
const roles:OrbitNode[]=[
 {id:"issuers",label:"Issuers",shape:"issuers",glyph:"issuers",caption:"Turn a methodology into certificates that services check. The issuer signs each one."},
 {id:"agents",label:"Agents",shape:"agents",caption:"Show how the agent behaves, for one exact version."},
 {id:"services",label:"Services",shape:"services",glyph:"services",caption:"Admit agents by certificate. Checking costs nothing."},
];
const stack:OrbitNode[]=[
 {id:"eas",label:"EAS",logo:{mono:`${MEDIA_BASE}/site/images/partners/eas-logo.png`,color:`${MEDIA_BASE}/site/images/partners/eas-logo.png`,ratio:1,tonal:true,label:true},caption:"EAS holds the certificate records, so anyone can check a record without us."},
 {id:"base",label:"Base",logo:{mono:"/images/partners/base_square_mono.svg",color:"/images/partners/base_square_blue.svg",ratio:1,label:true},caption:"The issuer signs the Agent Certificate on Base, where any service can check it."},
 {id:"ens",label:"ENS",logo:{mono:"/images/partners/ENSLogoBlack.svg",color:"/images/partners/ENSLogo.svg",ratio:109/48},caption:"ENS names for issuers and agents under licensr."},
 {id:"x402",label:"x402",logo:{mono:"/images/partners/x402_wordmark_dark.svg",color:"/images/partners/x402_wordmark_dark.svg",ratio:156/48},caption:"On admission, the service sends the x402 invoice and the work starts."},
];

export function EcosystemOrbit(){
 return <Band ink><Section id="ecosystem" className="sc-ecosystem"><SectionHead title="Who takes part" intro="Licensr assesses an agent, the accredited issuer signs the Agent Certificate on Base, and any service can check it."/><OrbitDiagram roles={roles} stack={stack}/></Section></Band>;
}
