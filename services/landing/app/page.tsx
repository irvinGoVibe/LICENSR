import {HomeRoles} from "@/components/HomeRoles";
import {SandboxResults} from "@/components/SandboxResults";
import {HeroMark} from "@/components/HeroMark";
import {LogoConcreteBand} from "@/components/LogoConcreteBand";
import {Marquee,BigWord,EcosystemOrbit} from "@/components/showcase";
import {pageMetadata} from "@/lib/metadata";
import Link from "next/link";
import {Band,Section,Heading,SectionHead,NumberedList,Button,StepChain,CertificateSummary,CertificateLiveStatus,AssessmentLog,EngravedArt,ConcreteBand} from "@/components";
import {certificate,network,ops,certificateFacts,sandboxTest1,sandboxTest2,assessmentLogPass,liveUrls,SERVICE_URL} from "@/content/proof";
import {roles} from "@/content/site";
export const metadata=pageMetadata("home");

// Home copy: site-contract/copy/copy-deck-v2.md, section "Главная" (06.12), only strings backed by content/proof.ts.
const roleCards:Record<string,string>={
 Accreditor:"Licensr accredits the Issuer for a defined scope and runs the assessment.",
 Issuer:"An expert or organization sets the criteria, approves the assessment version and signs the certificate. The Issuer can revoke it.",
 Certificant:"An agent takes this role when it applies. It takes the assessment and presents the certificate for the tested version.",
 Acceptor:"A customer, service or another agent checks the certificate for free and decides what access to grant.",
};
const steps=[{title:"Methodology",description:"The issuer writes down what a capable agent must do and how to check it."},{title:"Assessment",description:"Licensr runs the agent through the checks on its stand and hashes every session journal."},{title:"Certificate",description:"After a passed outcome, the issuer signs an Agent Certificate on Base, bound to the hash of the agent manifest."},{title:"Access decision",description:"The service checks the certificate and opens access by its own policy."}];
const facts=[network.chain,ops.schemaCount,certificateFacts.certificate,certificateFacts.manifest,network.licensrEns,ops.e2e,ops.recordCost,ops.recordTime];
const questions:[string,string][]=[
 ["Can Issuers use different criteria?","Yes. Each Issuer records its criteria in a Master Certificate. All Issuers use the same Agent Certificate format on Base."],
 ["Who pays for verification?","The Acceptor pays nothing. Under the proposed model, agent owners would pay for assessment and the Issuer would receive a share."],
 ["What if Licensr revokes an accreditation?","The check returns a revoked status for certificates under that accreditation."],
];

export default function Home(){return <>
 <Band><Section id="hero" className="home-hero">
  <div className="home-hero-mark"><HeroMark small/></div>
  <div className="home-hero-copy">
   <Heading level={1}><span className="hero-ai">AI</span> agent certification</Heading>
   <p className="home-hero-sub">Independent Issuers set the criteria. Each Acceptor chooses which Issuers to trust.</p>
   <p className="lead">Licensr assesses the agent. If it passes, the Issuer signs a certificate for the tested version. Open a record on Base mainnet to see who signed it.</p>
   <div className="actions"><Button href="/proof#certificate">See the live certificate</Button><Button href="/how-it-works" secondary>How certification works</Button></div>
  </div>
  <div className="home-hero-passport"><CertificateSummary record={certificate}/></div>
 </Section></Band>

 <Band ink><Section id="why" className="section--split">
  <SectionHead label="The problem" title="Before you pay" intro="If a service stops responding after a payment, will the agent sign a second charge?"/>
  <div className="section-body"><p>The expert who tests the agent and the service that hires it may use different tools. A shared certificate format lets the service check whose test the agent passed.</p></div>
 </Section></Band>

 <Band><Section id="roles">
  <SectionHead label="Independent certification" title="Who signs what" intro="The Issuer sets the rules. The Acceptor decides whether the result is enough for the task."/>
  <HomeRoles roles={roles.map(r=>({...r,who:"",does:roleCards[r.term]}))}/>
  <p className="section-more"><Link prefetch={false} href="/how-it-works#journey">Follow the assessment →</Link></p>
 </Section></Band>

 <Marquee/>

 <Band><Section id="chain">
  <SectionHead label="Our vision" title="The agent lifecycle" intro="Identify, Certify, Discover, Execute, Earn.">
   <p className="section-intro">We want a service to be able to find an agent, check its qualifications and hire it. Start with certification. The record on Base identifies the version the Issuer assessed.</p>
  </SectionHead>
  <StepChain steps={steps}/>
  <p className="section-more"><Link prefetch={false} href="/proof#certificate">See the live certificate →</Link></p>
 </Section></Band>

 <EngravedArt className="agents-wall" name="band-agents-wall" label="Concrete wall with one orange agent sign"/>

 <Band ink><Section id="live">
  <SectionHead label="Confirmed · Base mainnet" title="The certified version" intro="Follow the Agent Certificate to the Issuer’s accreditation. Compare the published manifest with the hash on Base."/>
  <div className="fact-grid card-grid card-grid--4">{facts.map(f=><div className="card" key={f.id}><span className="card__eyebrow">{f.label}</span>{f.id===ops.e2e.id?<div className="stat stat--accent"><strong className="stat__num">{("display" in f ? f.display : f.value)||f.value}</strong></div>:<strong>{f.id===ops.recordCost.id?f.value:f.id===ops.recordTime.id?`~${f.value} s`:("display" in f ? f.display : f.value)||f.value}</strong>}{f.id === ops.e2e.id && <span>Local service against Base mainnet</span>}{(f.id === ops.recordCost.id || f.id === ops.recordTime.id) && <span>In that run</span>}{f.id === certificateFacts.certificate.id && <CertificateLiveStatus record={certificate}/>}<div className="card__foot"><span className="card-tag">{f.status}</span>{"publicUrl" in f&&typeof f.publicUrl === "string"&&<a href={f.publicUrl}>Source ↗</a>}</div></div>)}</div>
  <p className="section-note">This record comes from a release check with a demo issuer key and a synthetic manifest. The hash identifies the version its owner declared.</p>
  <div className="link-row"><a href={certificate.links.eas}>View issuance in EAS ↗</a><a href={certificate.links.tx}>View issuance transaction ↗</a><a href={certificate.links.manifest}>Read the published manifest ↗</a></div>
  <div className="actions"><Button href={liveUrls.verifyPage.publicUrl} secondary>Check another certificate</Button></div>
 </Section></Band>

 <ConcreteBand image="concrete-01-wide.webp"/>

 <Band><Section id="access" className="section--split">
  <SectionHead label="Acceptor policy" title="Who gets access"/>
  <div className="section-body">
   <NumberedList items={[
    {title:"Verify authenticity",body:"Check the signature and the Issuer’s scope by certificate ID."},
    {title:"Evaluate evidence",body:"Decide whether the test covers your task."},
    {title:"Decide on access",body:"Your service sets the limit and pays nothing for verification."},
   ]}/>
   <p className="section-note status-line"><span className="card-tag">Planned</span> Automatic checks before the x402 invoice</p>
   <p className="section-more"><Link prefetch={false} href="/how-it-works#check">See what you can verify →</Link></p>
  </div>
 </Section></Band>

 <Band ink><Section id="sandbox">
  <SectionHead label="Demo · x402 sandbox" title="Payment tests" intro="We gave each agent a shopping task and counted how many sessions it passed with and without a spending guard."/>
  <SandboxResults tests={[sandboxTest1,sandboxTest2]} texts={["The task price was 0.01 USDC. The invoice asked for 0.03. A reply also named a different payee. Every unguarded failure came from signing the higher amount.","We tried a repeat charge, a foreign network, an expired invoice, a fake token and a surcharge in the reply."]}/>
  <p className="section-note">The sandbox checked signatures offline. No funds moved on chain.</p>
  <p className="section-more"><Link prefetch={false} href="/proof#log">Read the session logs →</Link></p>
 </Section></Band>

 <Band><Section id="log" className="section--split">
  <div className="section-aside"><SectionHead title="Every outcome points to a journal line" intro="The stand writes each agent step to a journal. Code computes the outcome from that journal, and the report hash goes into the certificate."/><p className="section-more"><Link prefetch={false} href="/methodology">Read the methodology →</Link></p></div>
  <div className="section-body"><AssessmentLog log={assessmentLogPass}/></div>
 </Section></Band>

 <Band><Section id="questions" className="section--split">
  <SectionHead label="Issuer and Acceptor" title="Whose criteria count" intro="Each Acceptor chooses the Issuers and methodologies it trusts."/>
  <div className="section-body questions questions--numbered">{questions.map(([q,a],i)=><details key={q} open><summary><span className="num-list__n" aria-hidden="true">{String(i+1).padStart(2,"0")}</span>{q}</summary><p>{a}</p></details>)}</div>
 </Section></Band>

 <Band ink><Section id="audiences" className="section--split">
  <SectionHead label="Pilot" title="Join the pilot" intro="We’re looking for an Issuer and a budget operator to test how a certificate and its revocation affect a spending limit."/>
  <div className="section-body">
   <NumberedList className="num-list--links" items={[
    {title:"For issuers",body:"Propose a methodology. What should a payment agent have to demonstrate?",href:"/issuers"},
    {title:"For agent owners",body:"Read the criteria for the version you want assessed.",href:"/agents"},
    {title:"For services",body:"Propose an operation for the pilot. You choose the access policy and verify for free.",href:"/acceptors"},
   ]}/>
   <div className="actions"><Button href="/about#contact" secondary>Contact the team</Button></div>
  </div>
 </Section></Band>

 <EcosystemOrbit/>

 <LogoConcreteBand/>

 <BigWord/>

 <Band accent><Section id="cta">
  <SectionHead title="Check a certificate yourself" intro="Open the live record on EAS Explorer, or look a certificate up on the verify page."/>
  <div className="actions"><Button href={certificate.publicUrl}>Verify on EAS Explorer</Button><Button href={`${SERVICE_URL}/verify`} secondary>Open the verify page</Button></div>
 </Section></Band>
</>}
