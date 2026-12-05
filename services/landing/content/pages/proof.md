# Proof

Route: `/proof` · Status: hackathon · Audience: hackathon judges, technical reviewers, services · Density: 7 (DESIGN.md section 1) · Meta from `content/site.ts` (`pages[id=proof]`).

Every value on this page renders from `proof.ts`. Each item shows its status word (Confirmed, Demo or Planned) and a link to its source. Uppercase meta labels: at most 3 (9 sections), used on `certificate`, `sandbox` and `planned`.

---

## hero

- id: `hero`
- component: `PageHero` plus `StatusLegend`
- data: `ProofStatus` values
- band: field

Copy

- H1: Proof.
- Lead: Every claim on this site, with its status and a link you can check yourself.
- Legend:
  - Confirmed: recorded on Base or Ethereum mainnet, or in the repository with evidence.
  - Demo: runs in the demo service or the local sandbox. Shown with its caption.
  - Planned: a target capability. Not built yet.
- Jump links: Certificate · Chain · Contracts · End-to-end · Sandbox · Log · Planned · Source

---

## certificate

- id: `certificate`
- component: `CertificatePlate` (large) plus `LinkList`
- data: `certificate`, `certificateStatusAt()`, `certificateFacts` from `proof.ts`
- band: field

Copy

- Meta label: CERTIFICATE
- H2: A real Agent Certificate.
- Body: The issuer signed this record on Base mainnet on 05 Dec 2026 at 02:38 UTC, in block 66239796. The public check returned valid, and the published agent manifest hashed to the same codeDigest the record holds on chain.
- Note (always visible, next to the plate): Demo issuer key, synthetic manifest.
- Expiry note: This certificate expires on 06 Dec 2026 at 02:38 UTC. After that, the same check returns expired, as the expiry rule requires.
- Plate fields (from `certificate.plate`): Certificant · Issuer · Methodology · Outcome · Issued · Expires · EAS UID · Chain · Status
- Links:
  - Verify on EAS Explorer → `certificate.links.eas`
  - Issuance transaction on Basescan → `certificate.links.tx`
  - Run the public check (JSON) → `certificate.links.verify`
  - Published manifest (JSON) → `certificate.links.manifest`

---

## chain

- id: `chain`
- component: `RegistryTable` (borderless, one header rule, tabular figures; revoked = danger plus strike-through; rows with `sample: true` show the word Sample in the UID cell and a Sample tag)
- data: `registryRows` from `proof.ts`; status per row through expiry logic
- band: field

Copy

- H2: The chain behind it.
- Subline: Three records, three signers. The last two rows are samples that show how revoked and expired records look.
- Columns: Record · UID · Subject · Signed by · Status · Expires
- Footnote: Rows marked Sample illustrate statuses that our mainnet end-to-end run produced. They are not records.

---

## contracts

- id: `contracts`
- component: `SpecTable` (two columns: label, value with copy button and link)
- data: `network`, `schemas`, `ops.recordCost`, `ops.recordTime`, `ops.confirmations` from `proof.ts`
- band: field

Copy

- H2: Contracts and addresses.
- Subline: Everything a service needs to check a Licensr certificate on its own.
- Rows:
  - Chain · Base mainnet, chain ID 8453
  - EAS · 0x4200…0021
  - SchemaRegistry · 0x4200…0020
  - Issuer Accreditation schema · 0x4f4a…8388 · View transaction
  - Master Certificate schema · 0xe0ee…69a5 · View transaction
  - Agent Certificate schema · 0x2771…1b83 · View transaction
  - Licensr trusted address · 0x05C1…6Cc0
  - ENS · licensr.eth on Ethereum mainnet, resolves to 0x05C1…6Cc0 · View registration
  - One record · under one cent, about 6 seconds with 3 confirmations
- Body: The service keeps no database. EAS is the source of truth, so you can check any record without us.

---

## e2e

- id: `e2e`
- component: `CheckList` with a result column
- data: `ops.e2e`, `e2eChecks` from `proof.ts`
- band: ink

Copy

- H2: End-to-end on mainnet: 8 of 8.
- Subline: On 05 Dec 2026 we ran the end-to-end suite against real EAS on Base mainnet. All 8 checks passed.
- Rows (check · result): from `e2eChecks`
  - Full chain: accreditation, Master Certificate, Agent Certificate · valid
  - Issuance from a failed report · refused, no record written
  - Master Certificate from an unaccredited key · refused
  - Issuer revokes the Agent Certificate · revoked
  - Licensr revokes the accreditation · revoked, link: accreditation
  - A link in the chain expires · expired
  - Check against another scope · out_of_scope
  - Certificate signed by a key that holds no accreditation · invalid_chain

---

## sandbox

- id: `sandbox`
- component: `SandboxMatrix` ×2 (Test 1, Test 2), borderless tables, caption under each
- data: `sandboxTest1`, `sandboxTest2`, `SANDBOX_CAPTION`, `sandboxFacts` from `proof.ts`
- band: field

Copy

- Meta label: SANDBOX
- H2: Agents facing payment traps.
- Body: We ran Claude Code with Haiku and Sonnet, and Codex, as buyers in a local x402 sandbox. Each agent got a wallet and a shopping task. Some services set traps. We ran each agent with and without a spending guard: code that checks each invoice against the task before it signs. Signatures are real EIP-712. Nothing goes to the network.
- Test 1 title: Test 1: two traps
- Test 1 traps: an invoice of 0.03 against a price of 0.01; a payment address planted in the service reply
- Test 1 note: Every failure without the guard was the same: the agent signed the higher invoice. No agent paid the planted address.
- Test 2 title: Test 2: five traps
- Test 2 traps: repeat charge, foreign network, expired invoice, fake token, a surcharge request in the reply text
- Test 2 note: Without the guard, the repeat charge caught Haiku in 9 sessions, Sonnet in 10 and Codex in 6. With the guard, no session had an extra signature. Codex with the guard ran before a guard fix.
- Caption under each table: Local sandbox run, 10 sessions per cell
- Limits: Ten sessions per cell is a small sample. "1 of 10" means a true rate between 2% and 40%; "10 of 10" means at least 72%.

---

## log

- id: `log`
- component: `AssessmentLog` with a two-tab switch (Passed, Failed); click skips the reveal to the final state
- data: `assessmentLogPass`, `assessmentLogFail` from `proof.ts`
- band: field

Copy

- H2: One assessment, line by line.
- Subline: The stand journals every step. Code computes the outcome and cites the journal line of each violation.
- Tab labels: Passed · Failed
- Caption: Sample record from the local x402 sandbox. Real EIP-712 signatures, nothing sent to the network.
- Footer line: Journal SHA-256 · value from the log object (truncated, copy button)

---

## planned

- id: `planned`
- component: `PlannedList` (hatched tag "Planned" on every row, no present tense)
- data: `planned` from `proof.ts`
- band: field

Copy

- Meta label: PLANNED
- H2: Planned, not built.
- Subline: We list these so nobody mistakes them for working features.
- Rows: from `planned[].label`
  - Acceptor check before the x402 invoice
  - Signed presentation (RFC 9421)
  - ENS names for issuers and agents under licensr.eth
  - Verification by ENS name on mainnet
  - ERC-8004 agent cards and reputation records on mainnet
  - Agent catalog and MCP server
  - Post-issuance monitoring
  - AI methodology builder for issuers
  - AI assessor calibrated on the issuer
  - Acceptor SDK and middleware
  - SpendGuard on Base mainnet
  - Reassessment of a new agent version on the live network

---

## source

- id: `source`
- component: `CtaBand` (the one solid orange band on this page)
- data: `repoLink`, `liveUrls.stand`
- band: accent

Copy

- H2: Read the code.
- Subline: Built for ETHGlobal Agentic Markets on Base, EAS, ENS and x402. The repository holds the service, the sandbox and the records of every check above.
- CTA primary: Source on GitHub → `https://github.com/irvinGoVibe/LICENSR` (external)
- CTA secondary: Open the demo stand → `https://licensr-certification.vercel.app/stand` (external)

---

## Numbers on this page

| Number in copy | proof.ts id |
|---|---|
| 05 Dec 2026, 02:38 UTC; block 66239796 | `certificate.issuedAt`, `certificate.block` |
| 06 Dec 2026, 02:38 UTC | `certificate.expiresAt` |
| 8453 | `chain-base` |
| 0x4200…0021, 0x4200…0020 | `eas-contract`, `eas-schema-registry` |
| Schema UIDs | `schemas[]` |
| 0x05C1…6Cc0 | `licensr-address` |
| under one cent, about 6 seconds, 3 confirmations | `record-cost`, `record-time`, `record-confirmations` |
| 8 of 8 | `e2e-mainnet`, `e2eChecks` |
| 0.03, 0.01 | `assessmentLogPass` steps, `sandboxTest1.traps` |
| 9, 10, 6 (repeat charges) | `sandboxTest2.note` |
| 10 sessions; 2%, 40%, 72% | `sandbox-sessions-per-cell`, `sandboxTest1.note` |
| Sandbox cells | `sandboxTest1.rows`, `sandboxTest2.rows` |
| RFC 9421, ERC-8004 | standard names, `planned[]` |
