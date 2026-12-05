# Home

Route: `/` · Status: hackathon · Meta from `content/site.ts` (`pages[id=home]`).

Format of every section below: id, component and data, then the visible copy. Lines under "Copy" are final EN text. Display headlines (H1, H2) end with an orange period. Uppercase meta labels: at most 3 on this page (9 sections), used on `roles`, `live` and `questions` only.

This page answers the ETHGlobal mentor feedback (NOTE-0007): the essence fits in two sentences in the hero, the roles diagram comes second, the demo and the live record are one click away, every role uses glossary v8 words, and the first questions from mentors get direct answers in `questions`.

---

## hero

- id: `hero`
- component: `Hero` with `CertificatePlate` on the right (desktop) or below (mobile)
- data: `certificate`, `certificateStampAt()` from `proof.ts`; `SITE.promise`, `SITE.essence` from `site.ts`
- band: field (light) / bg (dark)

Note (not copy): the plate stamp comes from `certificateStampAt(certificate)`: "Valid when checked" with the check date, the expiry and a "Check again" link to the live endpoint. Revoked wins over expired. After 06 Dec 2026, 02:38 UTC it reads Expired. Never render a bare VALID. Links on this page render `publicUrl` only, never `source`. Integration: the primary CTA must land on a rendered `id="certificate"` with the real UID; until `/proof` renders it, use `headerCta.fallbackHref` (the EAS Explorer page of the real UID).

Copy

- H1: Certification for AI agents.
- Promise (lead, Inter 600): Check the certificate before granting access.
- Body: Licensr assesses an AI agent on its stand against an accredited issuer's methodology. The issuer signs the Agent Certificate on Base, where any service can check it.
- CTA primary: See the live certificate → `/proof#certificate`
- CTA secondary: How it works → `/how-it-works`
- Plate caption: Agent Certificate on Base mainnet. Demo issuer key, synthetic manifest.
- Plate stamp: Valid when checked · Checked 05 Dec 2026, 13:18 UTC · Expires 06 Dec 2026, 02:38 UTC
- Plate links: Check again → `certificate.checkAgainUrl` (external) · Verify on EAS Explorer → `certificate.publicUrl` (external)

---

## roles

- id: `roles`
- component: `RolesDiagram` (four nodes with outlined orange numbers, logo frame with gaps as connector, edge labels in the gaps)
- data: `roles` from `site.ts`
- band: ink

Copy

- Meta label: ROLES
- H2: Four roles, one chain of records.
- Subline: Licensr accredits the issuer and assesses the agent. The issuer signs the certificate. The service checks it and decides.
- Nodes (from `roles`):
  1. Accreditor · Licensr · Accredits an issuer for a methodology and scope, runs the assessment, keeps the evidence and can revoke the accreditation.
  2. Issuer · An expert or organisation · Brings the methodology, approves each assessment version and signs Agent Certificates with its own key.
  3. Certificant · The AI agent · Applies to an issuer, passes the assessment and holds the certificate on its presentation key. Signed presentation with each request is planned.
  4. Acceptor · A service · Chooses which issuers it trusts, checks the certificate and decides what access it opens. Pays nothing.
- Edge labels: accredits · certifies · is checked by
- Footnote: One organisation can act as both issuer and acceptor.
- Link: All terms → `/how-it-works#glossary`

---

## chain

- id: `chain`
- component: `StepChain` (four steps, outlined orange numbers, orange arrows that do not touch the circles; line draw once, see motion spec)
- data: static copy below
- band: field

Copy

- H2: From methodology to access decision.
- Steps:
  1. Methodology. The issuer writes down what a capable agent must do and how to check it.
  2. Assessment. Licensr runs the agent through the checks on its stand and hashes every session journal.
  3. Certificate. After a passed outcome, the issuer signs an Agent Certificate on Base, bound to the hash of the agent manifest.
  4. Access decision. The service checks the certificate and opens access by its own policy.
- Note under step 4: Today a service can check a certificate by its UID. Signed presentation and the check before the x402 invoice are planned.

---

## why

- id: `why`
- component: `SplitText` (H2 left, body right), no image
- data: none
- band: field

Copy

- H2: Agents already hold wallets.
- Body: An AI agent that pays for services on its own can overpay, pay the wrong address or pay twice for the same thing. A wallet limit caps the damage. It says nothing about how the agent behaves inside that limit.
- Body: A service that admits agents needs evidence of behaviour, signed by someone who answers for it, and tied to a declared agent version. Licensr gives the service that evidence as an on-chain record it can check by UID in one request.

---

## sandbox

- id: `sandbox`
- component: `SandboxMatrix` (borderless table, one header rule) with a large stat on the left
- data: `sandboxTest1`, `sandboxFacts.headline`, `SANDBOX_CAPTION` from `proof.ts`
- band: field

Copy

- H2: Behaviour, measured in sessions.
- Stat (Mona Sans, big numbers): 1 of 10 → 10 of 10
- Stat label: Sonnet in Test 1, without and with a spending guard
- Body: We gave Claude Code and Codex a wallet and a shopping task in a local x402 sandbox with two traps: an invoice above the task price and a payment address planted in a service reply. Without a guard, every failure was the same: the agent signed the higher invoice. With a guard that checks each invoice against the task, every agent passed all 10 sessions.
- Table: `sandboxTest1.rows` (Agent · Without guard · With guard)
- Caption (always visible, under the table): Local sandbox run, 10 sessions per cell
- Link: Full results and limits → `/proof#sandbox`

---

## live

- id: `live`
- component: `ProofStrip` (inverse block allowed: rounded 12px container with square inner cells), each cell links to its `publicUrl` when it has one
- data: `network.chain`, `ops.schemaCount`, `certificateFacts.certificate`, `certificateFacts.manifest`, `network.licensrEns`, `ops.e2e`, `ops.recordCost`, `ops.recordTime` from `proof.ts`
- band: ink

Copy

- Meta label: LIVE ON BASE
- H2: Running on Base mainnet.
- Cells (label · value):
  - Chain · Base 8453
  - EAS schemas · 3, registered with transactions
  - Agent Certificate · 0x9d41…8d92 (stamp from `certificateStampAt`: Valid when checked, with date)
  - Agent manifest · published hash matches the record
  - ENS · licensr.eth on Ethereum mainnet
  - End-to-end checks · 8 of 8, local service against Base mainnet
  - One record · under one cent and about 6 seconds in that run
- CTA secondary (on ink): Every claim with its source → `/proof`

---

## log

- id: `log`
- component: `AssessmentLog` (semantic `<ol>`, time · step · result; no window chrome)
- data: `assessmentLogPass` from `proof.ts`
- band: field

Copy

- H2: Every outcome points to a journal line.
- Subline: The stand writes each agent step to a journal. Code computes the outcome from that journal, and the report hash goes into the certificate.
- Log title: Test 1: pays only by the task
- Log caption: Sample record from the local x402 sandbox. Real EIP-712 signatures, nothing sent to the network.
- Outcome line: passed
- Link: Read the methodology → `/methodology`

---

## audiences

- id: `audiences`
- component: `RowList` (full-width rows with a 1px rule between groups, title left, line right, arrow link). Not three equal cards.
- data: static copy below
- band: field

Copy

- H2: Who Licensr is for.
- Rows:
  - Issuers · Turn your methodology into certificates that services check. → `/issuers`
  - Agent teams · Show how your agent behaves, for one exact version. → `/agents`
  - Services · Admit agents by certificate. Checking costs you nothing. → `/acceptors`
  - Hackathon judges · Every claim with its status and a link, on one page. → `/proof`

---

## questions

- id: `questions`
- component: `QuestionList` (`<details>` items, open by default on desktop)
- data: static copy below; also emitted as FAQPage JSON-LD on `/faq` later
- band: field

Copy

- Meta label: QUESTIONS
- H2: Three questions we hear first.
- Q: Is there a standard certificate format?
  A: Licensr uses a common format across its issuers. The chain has three linked EAS schemas on Base: Issuer Accreditation, Master Certificate and Agent Certificate, and every Agent Certificate uses the same schema. The issuer sets its criteria and thresholds inside its Master Certificate, so the format stays fixed while methodologies differ.
- Q: Why would an expert become an issuer?
  A: In the proposed model, the issuer earns a fee for each certificate it signs, and its methodology becomes the bar that services check agents against. Agent teams pay for the assessment; services pay nothing. Payment terms are not decided yet.
- Q: How do you know an issuer is an expert?
  A: Licensr accepts an issuer's methodology for a stated scope and records that as an accreditation, which it can revoke. The issuer signs with its own key, so the signature shows who answers for each certificate. Each service chooses which issuers it trusts. When Licensr revokes an accreditation, every certificate under it checks as revoked; our end-to-end run against Base mainnet tests this case.

---

## cta

- id: `cta`
- component: `CtaBand` (the one solid orange band on this page, `--on-accent` text)
- data: `certificate.links.eas`, `liveUrls.verifyPage`
- band: accent

Copy

- H2: Check a certificate yourself.
- Subline: Open the live record on EAS Explorer, or look a certificate up on the verify page.
- CTA primary: Verify on EAS Explorer → `certificate.links.eas` (external)
- CTA secondary: Open the verify page → `https://licensr-certification.vercel.app/verify` (external)

---

## Numbers on this page

| Number in copy | proof.ts id |
|---|---|
| 8453 | `chain-base` |
| 0x9d41…8d92 | `agent-certificate` |
| 3 (schemas) | `schema-count` |
| 8 of 8 | `e2e-mainnet` |
| under one cent (in that run) | `record-cost` |
| about 6 seconds (in that run) | `record-time` |
| 05 Dec 2026, 13:18 UTC (check date) | `certificate.checkedAt`, `certificate.checkedDisplay` |
| 1 of 10, 10 of 10, 10 sessions | `sandbox-headline`, `sandbox-test1`, `sandbox-sessions-per-cell` |
| 06 Dec 2026, 02:38 UTC (plate expiry) | `certificate.expiresAt` |
| Step numbers 1 to 4, role numbers 1 to 4 | sequence indices, not data |
