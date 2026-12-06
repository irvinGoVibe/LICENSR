import {MEDIA_BASE} from "@/lib/media";
import Link from "next/link";
import { Band, Button, EngravedArt, Heading, NumberedList, Section, SectionHead, kwText, publicCertificate } from "@/components";
import { AccessDecisionStatus } from "@/components/AccessDecision";
import { DocGlyph, DocObject } from "@/components/DocObject";
import { certificate } from "@/content/proof";
import { certificateStatusAt } from "@/content/certificate-status";
import { paymentGate, verifyChecks } from "@/content/roles";
import { pageById } from "@/content/site";
import { pageMetadata } from "@/lib/metadata";
import "@/styles/roles.css";

const entry = pageById("acceptors")!;
export const metadata = pageMetadata("acceptors");

const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const methodology = certificate.plate.find(field => field.key === "methodology");

// The excerpt follows the record's status at build time, so it never shows "valid" for a record that has expired since the
// recorded check (the hero on this page computes the same status).
const responseStatus = certificateStatusAt(certificate);
const verifyResponseExcerpt = JSON.stringify({
  status: responseStatus,
  issuer: certificate.issuer,
  agent: {
    codeDigest: certificate.codeDigest,
    manifestMatches: certificate.manifestMatches,
  },
}, null, 2);

export default function Page() {
  const stub = entry.stub!;
  const record = publicCertificate(certificate);
  return <>
    <Section className="stub-hero">
      <div>
        <Heading level={1}>{stub.h1.replace(/\.$/, "")}</Heading>
        <DocObject
          glyph={<DocGlyph name="split" />}
          kicker="Before the 402"
          title="Access Decision"
          fields={[
            { label: "Certificate", value: short(certificate.uid) },
            { label: "Issuer", value: `${short(certificate.issuer)} · accepted` },
            { label: "Status", value: <AccessDecisionStatus record={record} part="status" /> },
            { label: "Methodology", value: methodology?.display || methodology?.value },
            { label: "Policy", value: "Issuers you trust" },
            { label: "Decision", value: <AccessDecisionStatus record={record} part="decision" /> },
          ]}
          foot={<div><a href={certificate.publicUrl}>Verify on EAS ↗</a><a href={certificate.checkAgainUrl}>Check again ↗</a></div>}
        />
      </div>
      <div>
        <p className="lead">{kwText(stub.body)}</p>
        <div className="actions">
          <Button href={stub.cta.href}>{stub.cta.label}</Button>
          {stub.secondary && <Button href={stub.secondary.href} secondary>{stub.secondary.label}</Button>}
        </div>
        <img className="stub-photo" src={`${MEDIA_BASE}/site/images/stage-access-wide.webp`} width="2400" height="800" alt="" loading="eager" />
      </div>
    </Section>

    <Band ink>
      <Section id="verify-checks" className="section--split role-section">
        <SectionHead
          label="Verification"
          title="What one call checks"
          intro={kwText("Send a certificate UID to check the chain of EAS records on Base. Use the result with your own access rules.")}
        />
        <div className="section-body">
          <dl className="role-facts">
            {verifyChecks.map(check => <div key={check.title}>
              <dt>{check.title}</dt>
              <dd>{check.body}</dd>
            </div>)}
          </dl>
        </div>
      </Section>
    </Band>

    <Band>
      <Section id="before-payment" className="role-section">
        <SectionHead
          label="Payment flow"
          title="Check the certificate before the 402"
          intro={kwText("Run the check when an agent asks your paid x402 service for a new task.")}
        />
        <NumberedList items={paymentGate} />
      </Section>
    </Band>

    <Band ink>
      <Section id="verify-example" className="section--split role-section">
        <SectionHead
          label="Public API"
          title="A verify request and response"
          intro="The response includes the chain status, issuer, assessment, agent version and linked records."
        />
        <div className="section-body role-api">
          <div className="role-api-block">
            <h3>Request</h3>
            <pre><code>GET {certificate.checkAgainUrl}</code></pre>
          </div>
          <div className="role-api-block">
            <h3>Response excerpt</h3>
            {responseStatus === certificate.status && <p className="role-api-time">Recorded <time dateTime={certificate.checkedAt}>{certificate.checkedDisplay}</time></p>}
            <pre><code>{verifyResponseExcerpt}</code></pre>
          </div>
          <p className="section-note">
            Read <code>status</code> for the current chain result. If a check fails, <code>reason</code> explains why
            and <code>failedLink</code> names the record when one is responsible.
          </p>
          <p className="section-more"><a href={certificate.checkAgainUrl}>Open the full JSON response ↗</a></p>
        </div>
      </Section>
    </Band>

    <Band>
      <Section id="verification-cost" className="section--text role-section">
        <SectionHead label="Cost" title="Free for services" />
        <p className="section-text">All certificate verification features are free for acceptors.</p>
        <p className="section-more"><Link href="/pricing#who-pays">See who pays →</Link></p>
      </Section>
    </Band>

    <EngravedArt className="agents-wall" name="band-gates-wall" label="Concrete wall with engraved access gates" />
  </>;
}
