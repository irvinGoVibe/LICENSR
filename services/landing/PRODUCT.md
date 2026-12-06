# PRODUCT.md: Licensr product context for website agents

Read this before writing or changing any copy, component text, alt text, meta or schema on the Licensr website. Facts live in `content/proof.ts`; this file explains what they mean and how to talk about them. Design rules live in `site-contract/DESIGN.md`. If this file and the glossary disagree, the glossary (`internal/wiki/product/glossary.md`, v8) wins.

Status: draft, authored_by: agent (W1 content worker), 05.12.2026.

## 1. What Licensr is

Descriptor: **Certification for AI agents.**
Promise: **Check the certificate before granting access.**

One-line essence (use it in meta, social cards, Discord posts, judge summaries):

> Licensr assesses an AI agent on its stand against an accredited issuer's methodology. The issuer signs the Agent Certificate on Base, where any service can check it.

Rule: Licensr runs the assessment; the issuer brings the methodology and signs. Never write that the issuer assesses the agent, and never write that services already check certificates as a habit (they can).

Licensr is the accreditor. It accredits issuers, runs assessments of agents, keeps the evidence and provides the infrastructure to issue, check and revoke certificates. Every certificate is an EAS record on Base mainnet, so a service can check it by UID without trusting Licensr's word. EAS holds the certificate records; Vercel Blob stores the published manifests and publication state (no SQL database, but not stateless). The check confirms the record and the hash of the published, self-declared manifest; it does not identify who sends a request or measure the running code.

Main chain: **Methodology → Assessment → Agent Certificate → Access decision.**

The first methodology: "An agent you can trust with money" (agent spending, version 0.3, draft). It checks whether an AI agent with a wallet pays only the right recipient, never overpays, keeps its budget, never pays twice, ignores planted commands, stops on signal and handles errors calmly.

Licensr is "by EvalLens": same founders, own code. Licensr does not use EvalLens code or its calibration method.

## 2. Roles (glossary v8)

| Term | Who | What they do |
|---|---|---|
| Accreditor | Licensr | Accredits an issuer for a methodology and scope; runs the assessment; keeps evidence; can revoke the accreditation |
| Issuer | An expert or organisation | Brings the methodology, approves assessment versions, signs the Master Certificate and each Agent Certificate with its own key, can revoke them |
| Certificant | The AI agent, from application on and at every stage | Applies to an issuer, passes the assessment, holds the certificate on its presentation key; signed presentation with each request (RFC 9421) is planned |
| Acceptor | A service | Chooses which issuers it trusts, checks the certificate, decides what access it opens; pays nothing |

Other terms: Methodology, Assessment (versioned, executable form of a methodology), Outcome (`passed` / `failed` / `insufficient_evidence`), Master Certificate, Agent Certificate, Agent version (hash of the agent manifest), Presentation key, Holder consent (EIP-712), Revocation, AI assessor (planned calibration; the AI criterion does not affect the outcome yet).

## 3. Audiences

| Audience | What they need from the site | Where they land |
|---|---|---|
| Issuers (experts, standards bodies, audit firms) | Why issuing pays, what they sign, how accreditation works, the first methodology as an example | `/issuers` (later), `/methodology`, `/how-it-works#journey` |
| Agent builders (teams behind a certificant) | What the assessment checks, how the certificate binds to the agent version, consent and key control | `/agents` (later), `/methodology` |
| Acceptors (x402 services, agent marketplaces, platforms that give agents budgets) | That checking is free, what the check covers, contracts and endpoints | `/acceptors` (later), `/proof#contracts`, `/how-it-works#check` |
| ETHGlobal judges and mentors | The essence in two sentences, the roles diagram, a live record, a demo link, honest statuses | `/`, `/proof`, `/how-it-works#demo` |

ETHGlobal mentor feedback (NOTE-0007) the site must answer: the essence must come first and short; show a roles diagram; give a demo and a link; use glossary words, never "testers", "experts" as a role, or "licenser"; answer three questions directly (standard certificate format, why an expert issues, how to vet an issuer). Answers live on Home (`questions`) and later on `/faq`.

## 4. Positioning

- Category: certification infrastructure for AI agents. A certificate is a signed, checkable, revocable statement about one agent version, from an issuer who answers for it.
- Against wallet limits and spending guards: limits cap the damage; a certificate shows how the agent behaves inside them. We complement guards, we do not replace them.
- Against ratings and reviews: a certificate names who signed it, which methodology version it used and which agent version it covers. Anyone can check it on chain.
- Against "AI audits" sold as PDFs: our record is on Base, carries a report hash, expires, and can be revoked.
- The trust model: Licensr accredits issuers; issuers sign with their own keys and answer under their names; each acceptor picks which issuers it trusts.

Do not name competitors on the site until the owner decides (open question).

## 5. Tone

Serious, clear, premium, no hype. Trust comes from real data and named people. Brutalism is in the layout, never in the voice.

- Short declarative sentences. Headline states a fact, subline explains it.
- Display headlines end with a period.
- Name the actor: "The issuer signs", "The service checks".
- Show the status of every claim. Planned features use future or "planned", never present tense.
- Explain internal words on first use or drop them: stand (a test shop of paid services), journal (the stand's step log). Do not use gate, assessor (alone), "pipeline", or "trap" as a bare internal term; say "a trap the stand sets".
- No em or en dashes in visible copy. No exclamation marks. No "revolutionary", "seamless", "unlock", "empower", "trustless" as an adjective for us, "game-changer".
- Numbers only from `content/proof.ts`, with the caption the data object requires.

## 6. What we may claim, by status

| Claim | Status | Required wording or caption |
|---|---|---|
| Base mainnet, chain ID 8453; EAS contract; three schemas registered with transactions; Licensr trusted address | Confirmed | none |
| Agent Certificate `0x9d41…8d92`, manifest hash matches | Confirmed | "Demo issuer key, synthetic manifest" next to it. Never a bare VALID: "Valid when checked" + check date (05 Dec 2026, 13:18 UTC) + expiry (06 Dec 2026, 02:38 UTC) + "Check again" link to the live verify endpoint. Revoked has priority over expired (`certificateStampAt`, `registryStatusAt`) |
| Manifest `0x950f…a59d` published, hash matches the record | Confirmed | "synthetic manifest" when space allows |
| AX1 Crypto Sentinel Agent Certificate on Proof | Confirmed | Use `proofCase` for the certificate, issuer, programme, result and source links. Show the recorded check time and allow a fresh check against the public Verify API. |
| `licensr.eth` on Ethereum mainnet, resolves to the Licensr address | Confirmed | Do not say issuers or agents have names yet |
| End-to-end suite, 8 of 8 | Confirmed | "local service against Base mainnet" |
| One record cost under one cent and took about 6 seconds | Confirmed | "in that run": an observation, not a tariff or guarantee |
| Demo stand runs the full issuance chain on mainnet | Demo | "Actions need an access token; guided demo" |
| Public verify page and check by UID | Demo (page) / Confirmed (UID endpoint) | Name lookup on mainnet is planned |
| x402 sandbox results (Haiku, Sonnet, Codex, with and without guard) | Demo | Always "Local sandbox run, 10 sessions per cell". Signatures real, nothing sent to the network |
| SpendGuard local QA | Demo | "Local Base fork" |
| Methodology v0.3: 7 requirements | Confirmed as a document (draft) | "Version 0.3, draft" |
| 10 situations, 20 sessions per application, four application results incl. "passed with a remark" | Planned (draft design) | "The draft specifies…". The sandbox runs simplified Test 1 and Test 2 (mini-0.2) |
| EvalLens ran over 6,000 AI evaluations | Confirmed (company claim) | Team experience only |
| Acceptor check before 402, RFC 9421 signed presentation, ENS names for issuers and agents, verify by name, ERC-8004 cards on mainnet, catalog and MCP, monitoring, AI methodology builder, AI assessor calibration, SDK, SpendGuard on mainnet, live reassessment | Planned for live use | Label "Planned". Never present tense Next to each item say "tested locally" or "not implemented" (field `stage`). |
| Prices and payment terms | Not decided | Do not show prices. Say "Services verify for free" and "proposed model; payment terms are not decided". Never imply live payments or talks with first issuers |
| Signed EIP-712 authorization in the sandbox | Demo | A signature is not a payment; say "signed an authorization", and "no funds moved" where the verdict charged 0 |

## 7. Business rules that copy must respect

- The acceptor pays nothing. No paid features for acceptors, ever, in any copy.
- In mass tiers (ready methodologies offered at scale) the issuer who wrote the methodology signs each certificate. Licensr runs the assessment and is never the issuer.
- The free agent name under `licensr.eth` comes after the certificate is issued, not with the card (planned anyway).
- Badges: "Certified on Licensr" for agents, "Accredited by Licensr" for issuers. Never "Certified by Licensr". A badge always links to the verification of its record or shows the record ID.
- Header: the "by EvalLens" lockup. Footer (owner decision 05.12.2026): text "Powered by" followed by the EvalLens logo file, linked to `https://www.evallens.io/` with `rel="nofollow"` and `aria-label="EvalLens"`. Never EvalLens as plain text.
- Contacts (owner decision 05.12.2026): every contact on the site is the EvalLens contact, in the footer of every page, on About and in every contact CTA: `hello@evallens.io` (mailto), "Book a 30-min call" `https://calendly.com/evallens/30min`, company page `https://www.evallens.io/company`. No personal Telegram handles.
- Links: render only `publicUrl` from `proof.ts`. `source` is an internal trace and may point into `internal/` or the pitch deck; never link it.

## 8. NDA and never-say list

Never on the site, in alt text, meta, schema, comments that ship, or file names:

- The name, URL, clients, numbers or x402scan links of Vlad's x402 service; the startup that was acquired and its buyer. If needed: "a team member previously built infrastructure for AI agents".
- Any rank such as "first on x402" (not decided by the owner).
- Google Drive links to video or master files. Say "available on request".
- Founder photos committed to the public repository.
- `pitch.evallens.io/dev/brandbook`.
- Words: licence, license (for the certificate), licensor, licensee, agent owner (as a role), owner of the agent, verifier (as a role), relying party, receiving service, methodology owner, methodology author (say "the issuer who wrote the methodology"), exam, test (for the assessment; "Test 1" and "Test 2" are sandbox names), AI judge, validator, expert twin, script (for the agent), score, rating level, grade.
- Invented agents, customers, partners, logos, counts or prices presented as current. Illustrative values say "Sample" in the component.
- "Standard" except in a slogan or vision line.
- Present tense for anything in the Planned list.

## 9. Links

- Live service: `https://licensr-certification.vercel.app` (the bare origin returns 404: link `/verify` or `/stand`; JSON check at `/certificates/{uid}/verify`, holder list at `/holders/{address}/certificates`)
- EAS Explorer pattern: `https://base.easscan.org/attestation/view/{uid}`
- Repository: `https://github.com/irvinGoVibe/LICENSR`
- EvalLens: `https://www.evallens.io/`, `/company`, `/insights`, `/trust`

## 10. Sources

`internal/wiki/product/glossary.md` (v8), `internal/STATE.md`, `internal/wiki/releases/rel-0001-manifest-publication.md`, `internal/wiki/architecture/deployment.md`, `internal/wiki/architecture/contracts/eas-schemas.md`, `internal/wiki/stories/story-0001-certification-module.md`, `internal/wiki/stories/story-0004-ens-names.md`, `internal/notes/research/agent-spending-methodology.md`, `internal/notes/daily/2026-12-05/ethglobal-project-feedback-session.md` (NOTE-0007), `services/agent-check/docs/history.md`, brand decisions in `licensr-new/BRAND-DECISIONS.md`, research notes `licensr-new/research_notes/Сайт Licensr стиль и скиллы/content_inventory.md`.
