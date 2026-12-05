# How it works

Route: `/how-it-works` · Status: hackathon · Meta from `content/site.ts` (`pages[id=how-it-works]`).

Uppercase meta labels: at most 3 (9 sections), used on `journey`, `access` and `glossary`. Status tags (Live, Demo, Planned) are status words, not meta labels; render them as small Inter 500 tags in sentence case.

---

## hero

- id: `hero`
- component: `PageHero` (H1, lead, one CTA), no plate
- data: `SITE.essence`
- band: field

Copy

- H1: How Licensr works.
- Lead: Four roles, three records on Base and one check before access.
- Body: Licensr assesses an AI agent on its stand against an accredited issuer's methodology. The issuer signs the Agent Certificate on Base, where any service can check it.
- CTA primary: See a real certificate → `/proof#certificate`

---

## roles

- id: `roles`
- component: `RolesDiagram` (same component as home) plus a borderless table with the four roles
- data: `roles` from `site.ts`
- band: ink

Copy

- H2: Who does what.
- Subline: Each role signs or checks something specific. Nobody signs on behalf of someone else.
- Table (Role · Who · Signs or checks):
  - Accreditor · Licensr · Signs the Issuer Accreditation. Can revoke it.
  - Issuer · An expert or organisation · Signs the Master Certificate and every Agent Certificate. Can revoke them.
  - Certificant · The AI agent · Signs its consent to the certificate (EIP-712) with its presentation key. Signing each request (RFC 9421) is planned.
  - Acceptor · A service · Checks the certificate. Signs nothing, pays nothing.
- Note: In ready methodologies offered at scale, the issuer who wrote the methodology signs each certificate. Licensr runs the assessment and never acts as the issuer.

---

## journey

- id: `journey`
- component: `IssuerPath` (six steps, outlined orange numbers; each step carries a status tag)
- data: static copy below; status words map to `proof.ts` (`liveUrls.stand` demo, `certificateFacts.certificate` confirmed, `planned`)
- band: field

Copy

- Meta label: THE PATH
- H2: The path of one agent.
- Steps:
  1. Methodology. The issuer defines the criteria, the checking algorithm and the scope, and fixes them as an assessment version. Status: Demo for criteria with thresholds, which the stand records in a Master Certificate.
  2. Accreditation. Licensr confirms the issuer's right to issue in that scope. The issuer then signs a Master Certificate. Status: Demo, on the stand.
  3. Application. The agent applies to the issuer it chose, with its agent version and the data the assessment needs. Status: Demo for enrolment in the sandbox (name, version, purpose, wallet). Choosing an issuer is planned.
  4. Assessment. Licensr runs the agent through the checks and builds a report. The issuer reviews disputed results. If evidence is missing, the agent team sees which. Status: Demo for the journal and the outcome computed by code. Issuer review of disputes is planned.
  5. Issuance. After a passed outcome, the issuer signs an Agent Certificate that points to the Master Certificate. Status: Live on Base mainnet.
  6. Check and access. A service checks the certificate and decides by its own policy. Status: Live as a check by UID. Signed presentation with each request and the check before the x402 invoice are planned.

---

## records

- id: `records`
- component: `RecordChain` (three linked plates left to right, each a rounded object on square structure) plus `SchemaTable`
- data: `schemas` from `proof.ts` (name, signer, schema string, UID truncated, tx link)
- band: field

Copy

- H2: Three records on Base.
- Body: Licensr signs the Issuer Accreditation. The issuer signs the Master Certificate, which fixes the assessment version and its criteria. For each agent that passes, the issuer signs an Agent Certificate that points to the Master Certificate and carries the agent version, the report hash and the result for every criterion.
- Body: All three are revocable EAS records on Base mainnet. Revoke any link and every certificate below it checks as revoked.
- Table columns: Record · Signed by · Fields · Schema UID · Registration
- Table link label per row: View transaction

---

## agent-version

- id: `agent-version`
- component: `SplitText` with a small `ManifestCard` (field list, no values beyond the real hash)
- data: `certificateFacts.manifest` from `proof.ts`
- band: field

Copy

- H2: A certificate covers one agent version.
- Body: The agent version is the hash of the manifest the agent team declares: the model with its exact snapshot, the system prompt hash, tools and MCP servers with versions, knowledge sources, the orchestration code hash, configuration and permissions. Change any of them and you have a new version that needs a new assessment.
- Body: After issuance, Licensr publishes the manifest and compares its hash with the record on every check. For the certificate on the Proof page, the published manifest hashes to 0x950f…a59d, the same value the record holds on chain. The check confirms the record and the published manifest. It does not identify who sends a given request and does not measure the code that runs; signed presentation and monitoring after issuance are planned.
- Body: The certificate goes to the agent's presentation key. Licensr issues nothing without the key holder's EIP-712 consent, so nobody can attach a certificate to someone else's key.
- Manifest card fields: model, systemPromptHash, tools, knowledge, orchestrationHash, config, permissions
- Link: Open the published manifest → `certificate.links.manifest` (external)

---

## check

- id: `check`
- component: `CheckList` (ordered list, each line a link in the chain) plus `StatusLegend` (status word plus colour; revoked = danger with strike-through)
- data: `liveUrls.verifyByUid` from `proof.ts`
- band: field

Copy

- H2: What the check covers.
- Subline: One public request by UID walks the chain. The service does not need to trust Licensr's word for any link.
- List:
  - The accreditation is signed by the trusted Licensr address
  - The Master Certificate and the Agent Certificate are signed by the accredited issuer
  - Each record uses the expected schema and points to the right parent
  - The linked accreditation and its scope
  - Expiry of every link
  - Revocation of every link
  - The scope the service asks about
  - The published manifest hash against the record
- Note: Which methodologies and issuers to accept is the service's own policy.
- Statuses: valid · revoked · expired · out_of_scope · invalid_chain
- Endpoint (Inter tabular): GET /certificates/{uid}/verify
- CTA secondary: Run it on the real certificate → `certificate.checkAgainUrl` (external)

---

## access

- id: `access`
- component: `StepChain` variant with a hatched (pending) style and a "Planned" tag on the section
- data: `planned` ids `plan-acceptor-gate`, `plan-signed-presentation`, `plan-sdk`
- band: ink

Copy

- Meta label: PLANNED
- H2: A check before every payment.
- Subline: Planned. This is how a paid x402 service will admit agents.
- Steps:
  1. The agent sends a request with its certificate, signed with its presentation key.
  2. The service checks the issuer signature, accreditation, Master Certificate, expiry, revocation and agent version, without calling Licensr.
  3. On refusal, the service returns the reason and the issuers it accepts.
  4. On admission, the service sends the x402 invoice and the work starts.
- Note: The service runs this check on every new task. After a revocation, the agent's next new task gets a refusal.

---

## demo

- id: `demo`
- component: `SplitText` with two buttons
- data: `liveUrls.stand`, `liveUrls.verifyPage`
- band: field

Copy

- H2: See it run.
- Body: The demo stand runs the full issuance chain across three roles on Base mainnet. Licensr accredits an issuer. The issuer issues a Master Certificate and an Agent Certificate. The certificant opens the certificate and checks every link. Records it writes stay on Base for good.
- Body: Actions on the stand need an access token, so we run it as a guided demo. The verify page opens for anyone.
- CTA primary: Open the demo stand → `https://licensr-certification.vercel.app/stand` (external)
- CTA secondary: Open the verify page → `https://licensr-certification.vercel.app/verify` (external)

---

## glossary

- id: `glossary`
- component: `Glossary` (definition list `<dl>`, two columns on desktop)
- data: `glossary` from `site.ts`
- band: field

Copy

- Meta label: GLOSSARY
- H2: Words we use.
- Subline: One term for one thing. These are the words on every Licensr page and record.
- Terms: from `glossary` (Accreditor, Issuer, Certificant, Acceptor, Methodology, Assessment, Outcome, Master Certificate, Agent Certificate, Agent version, Presentation key, AI assessor)
- Link: Read the first methodology → `/methodology`

---

## Numbers on this page

| Number in copy | proof.ts id |
|---|---|
| 3 (records) | `schema-count` |
| 0x950f…a59d | `manifest-hash` |
| Schema UIDs and transactions | `schemas[]` |
| Step numbers 1 to 6 and 1 to 4 | sequence indices, not data |
