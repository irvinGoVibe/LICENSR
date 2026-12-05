import {Band,Section,SectionHead} from "@/components";
import {OrbitDiagram,type OrbitNode} from "./OrbitDiagram";

// Captions reuse existing site copy (home audiences, roles intro, proof and acceptors pages).
const roles:OrbitNode[]=[
 {id:"issuers",label:"Issuers",caption:"Turn a methodology into certificates that services check. The issuer signs each one."},
 {id:"agents",label:"Agents",caption:"Show how the agent behaves, for one exact version."},
 {id:"services",label:"Services",caption:"Admit agents by certificate. Checking costs nothing."},
];
const stack:OrbitNode[]=[
 {id:"eas",label:"EAS",caption:"EAS holds the certificate records, so anyone can check a record without us."},
 {id:"base",label:"Base",caption:"The issuer signs the Agent Certificate on Base, where any service can check it."},
 {id:"ens",label:"ENS",caption:"ENS names for issuers and agents under licensr."},
 {id:"x402",label:"x402",caption:"On admission, the service sends the x402 invoice and the work starts."},
];

export function EcosystemOrbit(){
 return <Band><Section id="ecosystem" className="sc-ecosystem"><SectionHead title="Who takes part" intro="Licensr assesses an agent, the accredited issuer signs the Agent Certificate on Base, and any service can check it."/><OrbitDiagram roles={roles} stack={stack}/></Section></Band>;
}
