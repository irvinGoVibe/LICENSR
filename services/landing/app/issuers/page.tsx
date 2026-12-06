import {MEDIA_BASE} from "@/lib/media";
import Link from "next/link";
import { Band, Button, EngravedArt, Heading, NumberedList, Section, SectionHead, kwText } from "@/components";
import { DocGlyph, DocObject, DocSteps } from "@/components/DocObject";
import { certificate, contacts, methodology } from "@/content/proof";
import { issuerAccreditation } from "@/content/roles";
import { pageById } from "@/content/site";
import { pageMetadata } from "@/lib/metadata";
import "@/styles/roles.css";

const entry = pageById("issuers")!;
export const metadata = pageMetadata("issuers");

const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const chain = certificate.plate.find(field => field.key === "chain");

export default function Page() {
  const stub = entry.stub!;
  return <>
    <Section className="stub-hero">
      <div>
        <Heading level={1}>{stub.h1.replace(/\.$/, "")}</Heading>
        <DocObject
          glyph={<DocGlyph name="flag" />}
          kicker="Accreditation request"
          title="Issuer Application"
          fields={[
            { label: "Issuer", value: methodology.author },
            { label: "Issuer key", value: short(certificate.issuer) },
            { label: "Methodology", value: `${methodology.title}, v${methodology.version}`, wide: true },
            { label: "Scope", value: "Agent spending" },
            { label: "Chain", value: chain?.display || chain?.value },
            { label: "Signature", value: "EIP-712", wide: true },
          ]}
          foot={<DocSteps steps={issuerAccreditation.map(step => step.title)} current={0} />}
        />
      </div>
      <div>
        <p className="lead">{kwText(stub.body)}</p>
        <div className="actions">
          <Button href={stub.cta.href}>{stub.cta.label}</Button>
          {stub.secondary && <Button href={stub.secondary.href} secondary>{stub.secondary.label}</Button>}
        </div>
        <img className="stub-photo" src={`${MEDIA_BASE}/site/images/stage-methodology-wide.webp`} width="2400" height="800" alt="" loading="eager" />
      </div>
    </Section>

    <Band ink>
      <Section id="what-you-issue" className="section--text role-section">
        <SectionHead label="For issuers" title="Put your criteria to work" />
        <p className="section-text">{kwText("Licensr assesses agents against your criteria on its stand. When an agent passes, you sign an Agent Certificate on Base. Services can check which version passed, whose criteria it met and who signed it.")}</p>
        <p className="section-more"><Link href="/methodology">See the agent spending methodology →</Link></p>
      </Section>
    </Band>

    <Band>
      <Section id="accreditation" className="section--split role-section">
        <SectionHead
          label="Accreditation"
          title="From application to signing"
          intro="Email us with the methodology you want to bring and the behaviour it covers."
        />
        <div className="section-body">
          <NumberedList items={issuerAccreditation} />
          <p className="section-more"><Link href={contacts.email.href}>Email about accreditation ↗</Link></p>
        </div>
      </Section>
    </Band>

    <Band ink>
      <Section id="issuer-fees" className="section--text role-section">
        <SectionHead label="Issuer fees" title="How you earn" />
        <p className="section-text">Agent teams pay for the assessment. You earn a fee for each Agent Certificate you sign. Acceptors check certificates for free.</p>
        <p className="section-more"><Link href="/pricing#who-pays">See who pays →</Link></p>
      </Section>
    </Band>

    <Band>
      <Section id="issuer-control" className="section--text role-section">
        <SectionHead label="Issuer control" title="Keep control of what you sign" />
        <p className="section-text">You set the criteria and approve the assessment version. You sign the Master Certificate and each Agent Certificate with your own key. You can revoke the certificates you issue.</p>
      </Section>
    </Band>

    <EngravedArt className="agents-wall" name="band-issuers-wall" label="Concrete wall with engraved issuer signs" />
  </>;
}
