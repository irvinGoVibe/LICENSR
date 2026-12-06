import {MEDIA_BASE} from "@/lib/media";
import Link from "next/link";
import { Band, Button, ConcreteBand, EngravedArt, Heading, NumberedList, Section, SectionHead, kwText } from "@/components";
import { DocChip, DocGlyph, DocObject } from "@/components/DocObject";
import { certificate, certificateFacts, contacts } from "@/content/proof";
import { agentApplication } from "@/content/roles";
import { pageById } from "@/content/site";
import { pageMetadata } from "@/lib/metadata";
import "@/styles/roles.css";

const entry = pageById("agents")!;
export const metadata = pageMetadata("agents");

const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const agent = certificate.plate.find(field => field.key === "certificant");

export default function Page() {
  const stub = entry.stub!;
  return <>
    <Section className="stub-hero">
      <div>
        <Heading level={1}>{stub.h1.replace(/\.$/, "")}</Heading>
        <DocObject
          glyph={<DocGlyph name="star" />}
          kicker="Manifest record"
          title="Agent Version"
          status={<DocChip tone="accent">Bound to one version</DocChip>}
          fields={[
            { label: "Agent", value: agent?.display || agent?.value },
            { label: "Manifest hash", value: short(certificate.codeDigest) },
            { label: "Model snapshot", value: "In the manifest" },
            { label: "Prompt hash", value: "In the manifest" },
            { label: "Tools", value: "In the manifest" },
            { label: "Permissions", value: "In the manifest" },
            { label: "Consent", value: "EIP-712" },
            { label: "Presentation key", value: short(certificate.presentationKey) },
          ]}
          foot={certificateFacts.manifest.publicUrl && <div><a href={certificateFacts.manifest.publicUrl}>Open the published manifest ↗</a></div>}
        />
      </div>
      <div>
        <p className="lead">{kwText(stub.body)}</p>
        <div className="actions">
          <Button href={stub.cta.href}>{stub.cta.label}</Button>
          {stub.secondary && <Button href={stub.secondary.href} secondary>{stub.secondary.label}</Button>}
        </div>
        <img className="stub-photo" src={`${MEDIA_BASE}/site/images/stage-assessment-wide.webp`} width="2400" height="800" alt="" loading="eager" />
      </div>
    </Section>

    <Band ink>
      <Section id="what-we-assess" className="section--text role-section">
        <SectionHead label="Assessment scope" title="How one version handles money" />
        <p className="section-text">The assessment covers the version in your manifest, including the model snapshot, prompt hash, tools and permissions.</p>
        <p className="section-text">On the stand, the spending methodology checks whether your agent pays the right recipient, stays within budget and avoids a second charge when a payment response goes missing.</p>
        <p className="section-more"><Link href="/methodology#requirements">Read the spending requirements →</Link></p>
      </Section>
    </Band>

    <Band>
      <Section id="apply-for-assessment" className="section--split role-section">
        <SectionHead label="Application" title="Apply for an assessment" intro="Start by emailing us about the version you want to certify. Your team pays for the assessment." />
        <div className="section-body">
          <NumberedList items={agentApplication} />
          <p className="section-more"><Link href={contacts.email.href}>Email about an assessment ↗</Link></p>
        </div>
      </Section>
    </Band>

    <ConcreteBand image="concrete-01-wide.webp" />

    <Band ink>
      <Section id="what-you-get" className="section--text role-section">
        <SectionHead label="Certificate and name" title="A record services can verify" />
        <p className="section-text">{kwText("The paid package starts with an ENS name under licensr.eth. Once your agent passes, the issuer signs an Agent Certificate on Base. It identifies the assessed version and includes the outcome and report hash.")}</p>
        <p className="section-more"><Link href="/proof#certificate">See a certificate on Base →</Link></p>
      </Section>
    </Band>

    <Band>
      <Section id="when-to-reassess" className="section--text role-section">
        <SectionHead label="Validity" title="When you need a new certificate" />
        <p className="section-text">Any manifest change creates a new version. That version needs a new assessment and certificate.</p>
        <p className="section-text">The certificate also loses validity if it expires or the issuer revokes it. Its Master Certificate and the issuer’s accreditation must stay valid.</p>
      </Section>
    </Band>

    <EngravedArt className="agents-wall" name="band-seals-wall" label="Concrete wall with engraved certificate seals" />
  </>;
}
