import {MEDIA_BASE} from "@/lib/media";
import Link from "next/link";
import { Band, Button, EngravedArt, Heading, Section, SectionHead, kwText } from "@/components";
import { DocChip, DocGlyph, DocObject } from "@/components/DocObject";
import { pricingRows } from "@/content/roles";
import { pageById } from "@/content/site";
import { pageMetadata } from "@/lib/metadata";
import "@/styles/roles.css";

const entry = pageById("pricing")!;
export const metadata = pageMetadata("pricing");

export default function Page() {
  const stub = entry.stub!;
  return <>
    <Section className="stub-hero">
      <div>
        <Heading level={1}>{stub.h1.replace(/\.$/, "")}</Heading>
        <DocObject
          className="doc-object--prose"
          glyph={<DocGlyph name="route" />}
          kicker="Fee model"
          title="Who pays"
          fields={[
            { label: "Services that check certificates", value: <DocChip>Free</DocChip>, wide: true },
            { label: "Agent teams", value: "Pay for the assessment", wide: true },
            { label: "Issuers", value: "Earn a fee for each certificate they sign", wide: true },
            { label: "Ready methodologies at scale", value: "The methodology author signs, Licensr runs the assessment", wide: true },
          ]}
        />
      </div>
      <div>
        <p className="lead">{kwText(stub.body)}</p>
        <div className="actions">
          <Button href={stub.cta.href}>{stub.cta.label}</Button>
          {stub.secondary && <Button href={stub.secondary.href} secondary>{stub.secondary.label}</Button>}
        </div>
        <img className="stub-photo" src={`${MEDIA_BASE}/site/images/stage-certificate-wide.webp`} width="2400" height="800" alt="" loading="eager" />
      </div>
    </Section>

    <Band ink>
      <Section id="who-pays" className="role-section">
        <SectionHead label="By role" title="Who pays and who earns" />
        <div className="table-wrap role-pricing">
          <table aria-label="Fees by role">
            <thead>
              <tr><th scope="col">Who</th><th scope="col">Terms</th></tr>
            </thead>
            <tbody>
              {pricingRows.map(row => <tr key={row.audience}>
                <th scope="row">{row.audience}</th>
                <td>{row.terms}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </Section>
    </Band>

    <Band>
      <Section id="agent-package" className="section--text role-section">
        <SectionHead label="Agent teams" title="What the paid package covers" />
        <p className="section-text">{kwText("The package starts with an ENS name under licensr.eth and includes an assessment for one exact agent version. If the agent passes, the issuer signs its Agent Certificate on Base.")}</p>
        <p className="section-more"><Link href="/agents#apply-for-assessment">See how to apply →</Link></p>
      </Section>
    </Band>

    <Band ink>
      <Section id="at-scale" className="section--text role-section">
        <SectionHead label="At scale" title="Who does the work at scale" />
        <p className="section-text">When agent teams use a ready methodology, Licensr runs the assessment. The issuer who wrote the methodology signs each certificate for agents that pass.</p>
        <p className="section-more"><Link href="/issuers#accreditation">See how to become an issuer →</Link></p>
      </Section>
    </Band>

    <EngravedArt className="agents-wall" name="band-seals-wall" label="Concrete wall with engraved certificate seals" />
  </>;
}
