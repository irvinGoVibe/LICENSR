import type { ReactNode } from "react";
import { Band, Button, EngravedArt, Section, SectionHead, SandboxTable } from "@/components";
import { CopyHash } from "@/components/CopyHash";
import { LogTabs } from "@/components/LogTabs";
import { SectionIndex } from "@/components/nav/SectionIndex";
import { formatUtc } from "@/content/certificate-status";
import {
  assessmentLogFail, assessmentLogPass, easUrl, e2eChecks, e2eRunDate, network,
  proofCase, repoLink, sandboxFacts, sandboxTest1, sandboxTest2, schemas, truncateHex,
} from "@/content/proof";
import { publicLog } from "@/content/public-copy";
import { pageMetadata } from "@/lib/metadata";
import { ProofMotion } from "./ProofMotion";
import { ProofVerification } from "./ProofVerification";
import styles from "./proof.module.css";

export const metadata = pageMetadata("proof");

const sectionLinks = [
  ["certificate", "Certificate"], ["chain", "Evidence chain"],
  ["manifest", "Manifest"], ["technical", "Technical evidence"],
] as const;

function assessmentLogView({ title, caption, journalSha256, steps }: typeof assessmentLogPass) {
  return publicLog({ title, caption, journalSha256, steps: steps.map(({ time, step, result }) => ({ time, step, result })) });
}

function ProofLink({ href, children, ariaLabel }: { href: string; children: ReactNode; ariaLabel?: string }) {
  return <a href={href} aria-label={ariaLabel}>{children}<span aria-hidden="true">{href.startsWith("/") ? "→" : "↗"}</span></a>;
}

function ReferenceField({ label, value, display = value, publicUrl, linkLabel }: {
  label: string;
  value: string;
  display?: string;
  publicUrl?: string;
  linkLabel?: string;
}) {
  return (
    <div className={styles.referenceField}>
      <dt>{label}</dt>
      <dd className={styles.referenceValue}>
        <span className="data" title={value}>{display}</span>
        <span className={styles.referenceActions}>
          <CopyHash value={value} />
          {publicUrl && linkLabel && (
            <ProofLink href={publicUrl} ariaLabel={`${linkLabel} for ${label}`}>{linkLabel}</ProofLink>
          )}
        </span>
      </dd>
    </div>
  );
}

function ProofDetail({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <details className={styles.detail}>
      <summary>{title}<span aria-hidden="true" /></summary>
      <div className={styles.detailBody} id={id}>{children}</div>
    </details>
  );
}

export default function Proof() {
  const { agent, issuer, programme, uid, digest, issuedAt, checkpoint, chain, links } = proofCase;

  return (
    <ProofMotion>
      <Band>
        <Section id="hero" className={styles.hero}>
          <h1><span>A certificate</span><span>you can verify<span className="period">.</span></span></h1>
          <p className="lead">Follow a real Agent Certificate from the assessment result to the records you can inspect on Base.</p>
          <div className="actions">
            <Button href="#certificate">Explore the certificate</Button>
            <Button href="#chain" secondary>See the evidence chain</Button>
          </div>
        </Section>
        <div className={styles.heroArt} aria-hidden="true">
          <div data-proof-art="">
            <EngravedArt name="band-seals-wall" label="" />
          </div>
        </div>
      </Band>

      <SectionIndex entries={sectionLinks} />

      <Band ink>
        <Section id="certificate" className={styles.certificateSection}>
          <SectionHead title="An Agent Certificate in practice" />
          <div className={styles.certificateGrid}>
            <article className={styles.identity}>
              <div className={styles.identityTop}>
                <span>Agent Certificate</span>
                <span>{network.chain.display}</span>
              </div>
              <h3>{agent.name}</h3>
              <a className={styles.ens} href={links.namedVerify}>{agent.ens}</a>
              <dl className={styles.identityFacts}>
                <div><dt>Issuer</dt><dd>{issuer}</dd></div>
                <div><dt>Issued</dt><dd><time dateTime={issuedAt}>{formatUtc(issuedAt)}</time></dd></div>
                <div><dt>ERC-8004</dt><dd><a href={links.agent}>#{agent.registryId}</a></dd></div>
                <div><dt>EAS UID</dt><dd className="data" title={uid}>{truncateHex(uid)} <CopyHash value={uid} /></dd></div>
              </dl>
            </article>
            <ProofVerification checkpoint={checkpoint} verifyUrl={links.verify} uid={uid} digest={digest} />
            <div className={styles.outcome}>
              <h3>Assessment outcome</h3>
              <p className={styles.tally}>{programme.verified} <span>of</span> {programme.required}</p>
              <p>Required requests verified</p>
            </div>
            <div className={styles.programme}>
              <h3>{programme.title} <span>v{programme.version}</span></h3>
              <p>{programme.criterion}</p>
              <dl className={styles.scope}><dt>Scope</dt><dd className="data">{programme.scope}</dd></dl>
            </div>
          </div>
          <nav className={styles.sourceRail} aria-label="Certificate sources">
            <ProofLink href={links.transaction}>Issuance transaction</ProofLink>
            <ProofLink href={links.manifest}>Published manifest</ProofLink>
            <ProofLink href={links.verify}>Verification JSON</ProofLink>
          </nav>
        </Section>
      </Band>

      <Band>
        <Section id="chain" className={styles.chainSection}>
          <div className={styles.chainLayout} data-proof-chain="">
            <div className={styles.guideColumn}>
              <div className={styles.chainGuide} data-proof-guide="">
                <SectionHead title={<>Trace the evidence <span className={styles.inlineSeal} aria-hidden="true"><EngravedArt name="proof-seal" label="" /></span></>} />
                <p>Each record points to the one before it, from the issuer’s accreditation to the agent’s result.</p>
                <nav aria-label="Evidence records">
                  {chain.map((record, index) => (
                    <a key={record.id} href={`#${record.id}`}>
                      <span className={styles.guideNumber} aria-hidden="true">{index + 1}</span><span>{record.title}</span>
                    </a>
                  ))}
                </nav>
              </div>
            </div>
            <div data-proof-records="" className={styles.records}>
              <ol className={styles.chainRecords}>
                {chain.map((record, index) => (
                  <li key={record.id} id={record.id}>
                    <span className={styles.recordNumber} aria-hidden="true">{index + 1}</span>
                    <div>
                      <h3>{record.title}</h3>
                      <p>{record.summary}</p>
                      <p className={styles.signer}>Signed by <strong>{record.signedBy}</strong></p>
                      <div className={styles.recordSource}>
                        <span className="data" title={record.uid}>{truncateHex(record.uid)}</span>
                        <ProofLink href={easUrl(record.uid)}>View in EAS</ProofLink>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
              <div className={styles.manifest} id="manifest">
                <h3>Verify the manifest</h3>
                <p>Licensr hashes the published manifest and compares it with the digest the issuer recorded on Base.</p>
                <div className={styles.recordSource}>
                  <span className="data" title={digest}>{truncateHex(digest)} <CopyHash value={digest} /></span>
                  <ProofLink href={links.manifest}>Read the manifest</ProofLink>
                </div>
              </div>
            </div>
          </div>
        </Section>
      </Band>

      <Band>
        <Section id="technical" className={styles.technical}>
          <SectionHead title="Technical evidence" />
          <div className={styles.details}>
            <ProofDetail id="contracts" title="Contracts and schemas">
              <div className={styles.referenceGrid}>
                <dl className={styles.referenceContext}>
                  <ReferenceField label="Base mainnet" value={network.chain.value} display={`Chain ID ${network.chain.value}`} />
                  <ReferenceField {...network.licensrAddress} linkLabel="Basescan" />
                  <ReferenceField {...network.licensrEns} linkLabel="Etherscan" />
                </dl>
                <div className={styles.referencePanel}>
                  <h3>Contracts</h3>
                  <dl>
                    <ReferenceField {...network.eas} linkLabel="Basescan" />
                    <ReferenceField {...network.schemaRegistry} linkLabel="Basescan" />
                  </dl>
                </div>
                <div className={`${styles.referencePanel} ${styles.schemaPanel}`}>
                  <h3>Certificate schemas</h3>
                  <dl>
                    {schemas.map(schema => (
                      <ReferenceField
                        key={schema.id}
                        label={schema.name}
                        value={schema.uid}
                        display={truncateHex(schema.uid)}
                        publicUrl={schema.publicUrl}
                        linkLabel="EAS Explorer"
                      />
                    ))}
                  </dl>
                </div>
              </div>
            </ProofDetail>
            <ProofDetail id="e2e" title="End-to-end checks on Base mainnet">
              <p>On {e2eRunDate}, all {e2eChecks.length} checks passed in a run against EAS on Base mainnet.</p>
              <div className="row-list">
                {e2eChecks.map(check => <div key={check.id}><strong>{check.check}</strong><span>{check.result}</span></div>)}
              </div>
            </ProofDetail>
            <ProofDetail id="test-runs" title="Spending guard test runs">
              <p>Each configuration ran {sandboxFacts.sessionsPerCell.value} local test sessions with and without a spending guard.</p>
              <div className={styles.sandbox} id="sandbox"><SandboxTable data={sandboxTest1} /><SandboxTable data={sandboxTest2} /></div>
            </ProofDetail>
            <ProofDetail id="log" title="Assessment journal">
              <LogTabs passedLog={assessmentLogView(assessmentLogPass)} failedLog={assessmentLogView(assessmentLogFail)} />
            </ProofDetail>
          </div>
        </Section>
      </Band>

      <Band accent>
        <Section id="source" className={styles.finalAction}>
          <SectionHead title="Check another certificate" intro="Search by an ENS name or wallet address to inspect an agent or issuer." />
          <div className="actions">
            <Button href="/verify" secondary>Open Verify</Button>
            <ProofLink href={repoLink.href}>Read the code</ProofLink>
          </div>
        </Section>
      </Band>
    </ProofMotion>
  );
}
