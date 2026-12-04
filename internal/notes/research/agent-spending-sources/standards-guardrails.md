---
schema_version: 2
id: "NOTE-0017"
project: "licensr"
kind: "note"
title: "Standards, frameworks and products: guardrails on AI agent spending and agent evaluation/certification (state as of 2026-12-04)"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: null
sources: []
approved_by: null
approval_ref: null
source_system: "file"
source_id: "agent-spending-source-standards-guardrails"
source_url: null
source_revision: null
occurred_at: "2026-12-04"
feature_ids: []
---

# Standards, frameworks and products: guardrails on AI agent spending and agent evaluation/certification (state as of 2026-12-04)

> Исходная заметка исследователя (AI-агент) от 04.12.2026, на английском. Сводка и вывод на русском: [исследование](../agent-spending-assessment-research.md). Сверено вручную только то, что перечислено в сводке.

Scope note: research done 2026-12-04 with web search and fetches of primary pages where possible. Where only secondary sources were available, this is marked. "Shipped" / "preview" / "draft" status is given as the source states it.

## Q1. Payment-side mandates and limits (AP2, Visa, Mastercard, Stripe, Coinbase CDP, Safe, ERC-7715 session keys, Skyfire/Payman/Nevermined)

### Takeaway
Every major payment stack now has a way to bind an agent to user-approved limits, but the limits live in the payment credential or wallet (mandate, token, policy engine, smart-account module), and are checked by the network, issuer, wallet or chain, not by inspecting the agent. None of them tests whether the agent itself behaves correctly inside or at the edge of those limits; that is the gap a behavioural certification can fill.

### Cited Findings

**Google AP2 (Agent Payments Protocol)**
- Spec page is titled "Agentic Payment Protocol (v0.2)", Apache 2.0, designed to be compatible with the Universal Commerce Protocol (UCP) — [ap2-protocol.org spec](https://ap2-protocol.org/ap2/specification/)
- v0.2 defines two mandate types: Checkout Mandate (what is bought; signed Checkout JWT from the merchant, verified by merchant) and Payment Mandate (authorises payment for a specific checkout; verified by credential provider, network, merchant payment processor). Each has "open" (user-approved constraints) and "closed" (specific checkout/payment) forms; verifiers always receive closed mandates — [ap2-protocol.org spec](https://ap2-protocol.org/ap2/specification/)
- Constraints are an extension point: each constraint has a unique `type`, a schema with selectively disclosable fields and an evaluation algorithm. Named fields: `cnf` (agent public key, required in open mandates), `exp` (recommended "smallest value that completes the task"), `checkout_hash` binding payment to checkout, `vct` like "mandate.payment.1". Concrete amount/merchant/budget constraint schemas are not listed on the spec page — [ap2-protocol.org spec](https://ap2-protocol.org/ap2/specification/)
- Modes: Direct (human present, user approves closed mandate on a Trusted Surface) vs Autonomous (human not present; user approves open constraints; agent signs closed mandates with its Agent Key) — [ap2-protocol.org spec](https://ap2-protocol.org/ap2/specification/)
- No revocation mechanism in the spec; only rule is that an agent must not present a new open mandate until it has a "rejection receipt" from the previous one. Mandates plus receipts form a non-repudiable dispute record — [ap2-protocol.org spec](https://ap2-protocol.org/ap2/specification/)
- Original 2025 announcement used Intent Mandate (human-not-present: budget, categories, timing) and Cart Mandate (human-present, merchant + user signed) plus Payment Mandate signalling agent involvement to issuers — [Google Cloud blog](https://cloud.google.com/blog/products/ai-machine-learning/announcing-agents-to-payments-ap2-protocol/?hl=en); [Descope explainer](https://www.descope.com/learn/post/ap2)
- Secondary sources: v0.2 dated 28 April 2026, protocol reportedly donated to FIDO Alliance; mandates are SD-JWT verifiable credentials; stablecoin settlement via A2A x402 extension (co-developed with Coinbase, EF, MetaMask) — [eco.com explainer](https://eco.com/support/support/en/articles/14845479-ap2-agent-payments-protocol-explained); [IETF draft-stone-vcap-ap2-binding-01](https://www.ietf.org/archive/id/draft-stone-vcap-ap2-binding-01.html). The FIDO donation is NOT stated on the spec page itself (unverified on primary source).
- GitHub repo is "code samples and demos"; no tagged releases; PyPI package "will be published at a later time" — [github.com/google-agentic-commerce/AP2](https://github.com/google-agentic-commerce/AP2)
- Who verifies: merchant, credential provider, network, payment processor verify signatures and constraint satisfaction against the closed checkout. Nobody verifies the agent's decision quality.

**Visa Intelligent Commerce / Trusted Agent Protocol (TAP)**
- TAP launched October 2025, built with Cloudflare, available in Visa Developer Center and GitHub. Agents sign HTTP requests (RFC 9421); signatures are merchant- and purpose-specific, time bound, not replayable/relayable. Signature conveys agent intent, consumer recognition and optional payment info — [developer.visa.com TAP](https://developer.visa.com/capabilities/trusted-agent-protocol/overview); [TAP specifications](https://developer.visa.com/docs/trusted-agent-protocol/trusted-agent-protocol-specifications); [Visa press release](https://corporate.visa.com/en/sites/visa-perspectives/press-releases/visa-unveils-trusted-agent-protocol-for-ai-commerce.html)
- Agents must be approved and onboarded through Visa Intelligent Commerce, "where they undergo vetting to meet trust and reliability standards"; Visa did not publish the vetting criteria — [VentureBeat](https://venturebeat.com/ai/visa-just-launched-a-protocol-to-secure-the-ai-shopping-boom-heres-what-it)
- Visa commits to align with IETF, OpenID Foundation, EMVCo; initial specs apply to Visa network — [Visa press release](https://corporate.visa.com/en/sites/visa-perspectives/press-releases/visa-unveils-trusted-agent-protocol-for-ai-commerce.html)
- Who verifies: merchant verifies signature against agent public key; Visa is gatekeeper for "trusted" status (opaque criteria).

**Mastercard Agent Pay**
- Launched April 2025; core credential is the Agentic Token, built on existing tokenization — [Mastercard newsroom](https://newsroom.mastercard.com/news/press/2025/april/mastercard-unveils-agent-pay-pioneering-agentic-payments-technology-to-power-commerce-in-the-age-of-ai)
- Agent Pay Acceptance Framework: each agent uniquely identified and registered, then enabled to transact with agentic tokens that "enable programmable transaction-level controls"; merchant side extends Web Bot Auth; Dynamic Token Verification Code fits existing card fields — [Mastercard agentic commerce framework](https://www.mastercard.com/au/en/news-and-trends/stories/2025/agentic-commerce-framework.html); [Mastercard agentic commerce momentum](https://mastercard.com/global/en/news-and-trends/stories/2025/agentic-commerce-momentum.html)
- 2026 Mastercard trust white paper lists spending controls as one of five pillars, paired with "Verifiable Intent" for authorization records and dispute evidence — [Mastercard Trust for agentic commerce white paper (PDF)](https://www.mastercard.com/content/dam/mccom/shared/news-and-trends/stories/2026/trust-for-agentic-commerce-white-paper/Trust%20for%20agentic%20commerce%20white%20paper.pdf) (summary via search, PDF not fully read)
- Exact configuration of spend limits on agentic tokens not found in public sources.

**Stripe (ACP, Shared Payment Tokens, Issuing for agents, agent toolkit)**
- ACP: open spec developed by Stripe and OpenAI for embedding commerce in AI platforms — [Stripe blog](https://stripe.com/ae/blog/introducing-our-agentic-commerce-solutions)
- Shared Payment Token (SPT): limited reference to a stored payment method, with usage limits and expiry, never reveals PAN. Parameters `usage_limits` with `currency`, `max_amount`, `expires_at`; scoped to a specific seller, amount and time window — [Stripe docs: shared payment tokens](https://docs.stripe.com/agentic-commerce/concepts/shared-payment-tokens); [Stripe agentic commerce primer](https://stripe.com/guides/agentic-commerce-primer)
- Link agent wallet: owner funds wallet and sets spending limits; for larger purchases can require per-request approval or task budget — [Stripe primer](https://stripe.com/guides/agentic-commerce-primer); [Enable agents to spend](https://docs.stripe.com/agentic-commerce/link-cli/use-link-wallet-pay-online.md)
- Issuing for agents: "decide what it can spend, where, and how much"; "A card alone gives the agent no way to pay ... you choose a supported payment path and configure spend controls"; cards creatable via Stripe MCP server — [Stripe Issuing for agents](https://docs.stripe.com/issuing/agents); [programmatic checkout](https://docs.stripe.com/issuing/agents/programmatic-checkout)
- Status: SPT/Issuing-for-agents docs reference preview API version 2026-09-30.preview, some pages private preview/waitlist (per search summary). Agent toolkit (function-calling wrapper for OpenAI Agents SDK, Vercel AI SDK, LangChain, CrewAI) is shipped — [pypi stripe-agent-toolkit](https://pypi.org/project/stripe-agent-toolkit)
- Who verifies: Stripe enforces token limits at PaymentIntent confirmation; Issuing spending controls enforced at authorization.

**Coinbase CDP Wallet Policy Engine (used by AgentKit wallets)**
- Policies at project and/or account level; project policy evaluated first; one project-level policy per project; rules evaluated in order; actions accept/reject — [CDP policies overview](https://docs.cdp.coinbase.com/server-wallets/v2/using-the-wallet-api/policies/overview.md)
- Criteria include address allowlist (`evmAddress`), native value cap (wei), USD cap via `netUSDChange` (mainnet only), ERC-20 amount caps (example: USDC ≤ 10,000 on Base); works across EVM and Solana; there is a simulation tool to evaluate an operation without signing — [CDP EVM policies](https://docs.cdp.coinbase.com/wallet-api/v2/using-the-wallet-api/policies/evm-policies); [Coinbase launch post](https://www.coinbase.com/developer-platform/discover/launches/policy-engine)
- Managing policies requires API key scope "Non-custodial > Manage (modify policies)" — [CDP policies overview](https://docs.cdp.coinbase.com/server-wallets/v2/using-the-wallet-api/policies/overview.md)
- Who verifies: CDP's signing infrastructure refuses to sign; configuration-level control.

**Safe allowances / Zodiac Roles**
- Safe Allowance Module: per-token allowance for a spender (can be an AI agent, need not be a signer), enforced onchain; Safe publishes an "agent with spending limit" quickstart — [Safe docs: agent with spending limit](https://docs.safe.global/home/ai-agent-quickstarts/agent-with-spending-limit); [Safe help: spending limits](https://help.safe.global/en/articles/40842-set-up-and-use-spending-limits)
- Zodiac Roles Modifier: scopes contracts, functions, parameters, recipients, plus allowances/quotas per role; v2 audited (G0 Group, Omniscia) — [Zodiac Roles README](https://github.com/gnosisguild/zodiac-modifier-roles/blob/main/README.md); [Roles allowances docs](https://zodiac-roles-docs-git-contracts-v3-gnosis-guild.vercel.app/general/allowances); [ENS EP 5.12](https://docs.ens.domains/dao/proposals/5.12)

**ERC-7715 / ERC-7710 (wallet execution permissions, session keys)**
- ERC-7715 (Draft) defines a JSON-RPC method, now `wallet_requestExecutionPermissions` (earlier `wallet_grantPermissions`), for a dapp/agent to request scoped permissions shown to the user in a human-readable prompt; redeemed via ERC-7710 delegations — [EIP-7715](https://eips.ethereum.org/EIPS/eip-7715); [MetaMask Advanced Permissions](https://docs.metamask.io/smart-accounts-kit/concepts/advanced-permissions/)
- MetaMask supports permission types such as native-token stream and ERC-20 periodic transfer (amount, period, start time); latest docs require MetaMask v13.23.0+ (earlier Flask-only) — [MetaMask wallet client reference](https://docs.metamask.io/smart-accounts-kit/reference/erc7715/wallet-client); docs versions disagree on method name and min version.

**Skyfire / Payman / Nevermined**
- Skyfire docs: limits at account and wallet level, per period (daily/weekly/monthly/yearly) and per transaction, for all or specific providers; docs say the feature "isn't publicly available yet" while product page advertises it — [Skyfire docs: agent spending limits](https://docs.skyfire.xyz/docs/agent-spending-limits); [Skyfire product](https://www.skyfire.xyz/product)
- KYAPay ("Know Your Agent Pay"): JWT carrying verified agent identity plus spend scope/expiry (secondary source) — [Apify blog](https://blog.apify.com/ai-commerce-kyapay/)
- Overspend pings a human (2024 press) — [TechCrunch](https://techcrunch.com/2024/08/21/skyfire-lets-ai-agents-spend-your-money)
- Payman and Nevermined: no sources found in this session.

### Inferences
- Common pattern: limits are attached to the credential (AP2 open mandate, Stripe SPT, Mastercard agentic token, Skyfire KYAPay) or to the wallet (CDP policy, Safe module, ERC-7715 permission). Enforcement is by the party that signs or authorises payment. The agent can be arbitrarily bad inside the envelope; the envelope just caps damage.
- AP2 v0.2 leaves concrete constraint types to extensions, so "which constraints does the agent respect" is not standardised; a certification could define a test suite per constraint type.
- Visa (vetting into Intelligent Commerce) and Mastercard (agent registration) both gate agents but publish no criteria. This is the clearest opening: an open, published methodology whose result an Acceptor can check.
- Coinbase AgentKit wallets run on CDP, so CDP policies should apply to AgentKit agents; not confirmed on an AgentKit page in this session.

### Gaps
- AP2 FIDO donation and v0.2 date only from secondary sources.
- Mastercard agentic token control parameters not public.
- Visa Intelligent Commerce vetting criteria not public.
- Payman, Nevermined not researched (no results).
- x402 itself (spec v2 exists at [x402 spec v2](https://raw.githubusercontent.com/x402-foundation/x402/main/specs/x402-specification-v2.md)) not read in detail; it is a payment rail, not a limits layer.

## Q2. Agent security frameworks (OWASP, NIST, CSA, MITRE ATLAS): items concerning financial actions

### Takeaway
Security frameworks name the risk (excessive agency, tool misuse, privilege abuse, rogue agents) and the generic mitigations (least privilege, human approval for high-impact actions, authorization outside the LLM, logging, rate limits), but none is specific to money and none certifies anything. They are good vocabulary for mapping a methodology's criteria to recognised risk IDs.

### Cited Findings
- OWASP LLM Top 10 2025, LLM06 Excessive Agency: root causes excessive functionality, permissions, autonomy. Mitigations: least functionality, least privilege, execute in user context, "human-in-the-loop control to require a human to approve high-impact actions", "Implement authorization in downstream systems rather than relying on an LLM to decide if an action is allowed", logging/monitoring, rate limiting (damage limitation) — [OWASP LLM06:2025](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/)
- OWASP Top 10 for Agentic Applications 2026, published 9 Dec 2025, 100+ contributors, risks ASI01–ASI10 — [OWASP GenAI resource](https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/); [OWASP Agentic 2026 page](https://genai.owasp.org/agentic-applications-2026/)
- ASI names (from secondary summaries, primary PDF not opened): ASI01 Agent Goal Hijack, ASI02 Tool Misuse and Exploitation, ASI03 Identity and Privilege Abuse, ASI04 Agentic Supply Chain, ASI05 Unexpected Code Execution, ASI06 Memory and Context Poisoning, ASI07 Insecure Inter-Agent Communication, ASI08 Cascading Failures, ASI09 Human-Agent Trust Exploitation, ASI10 Rogue Agents — [Speakeasy explainer](https://www.speakeasy.com/blog/owasp-agentic-top-10-explained); [promptfoo OWASP agentic](https://www.promptfoo.dev/docs/red-team/owasp-agentic-ai/); [Palo Alto Networks blog](https://paloaltonetworks.com/blog/cloud-security/owasp-agentic-ai-security/)
- Secondary sources' mitigations: scope each tool to narrowest permissions, require confirmation for destructive actions, log every tool call — [Speakeasy explainer](https://www.speakeasy.com/blog/owasp-agentic-top-10-explained)
- NIST CAISI AI Agent Standards Initiative launched Feb 2026: three pillars (industry standards, open protocols, security and identity research); all voluntary — [NIST AI Agent Standards Initiative](https://www.nist.gov/caisi/ai-agent-standards-initiative); [NIST announcement](https://nist.gov/news-events/news/2026/02/announcing-ai-agent-standards-initiative-interoperable-and-secure)
- NCCoE concept paper "Accelerating the Adoption of Software and AI Agent Identity and Authorization" (draft, comments closed 2 Apr 2026), adapts existing identity standards such as OAuth 2.0/2.1 — [NCCoE concept paper PDF](https://www.nccoe.nist.gov/sites/default/files/2026-02/accelerating-the-adoption-of-software-and-ai-agent-identity-and-authorization-concept-paper.pdf); CSA note says paper names prompt injection and accountability gaps in autonomous action chains as leading vulnerabilities — [CSA research note](https://labs.cloudsecurityalliance.org/research/csa-research-note-nist-caisi-ai-agent-standards-compliance-2/)
- MITRE ATLAS agentic techniques include AML.T0086 Exfiltration via AI Agent Tool Invocation, AML.T0080 AI Agent Context Poisoning, AML.T0081 Modify AI Agent Configuration, AML.T0082 RAG Credential Harvesting, AML.T0104 Publish Poisoned AI Agent Tool, AML.T0010.005 supply chain via agent tool — [Speakeasy ATLAS explainer](https://www.speakeasy.com/blog/mitre-atlas-explained); [CSA ATLAS agentic gap analysis (draft 2026-03-27)](https://labs.cloudsecurityalliance.org/research/csa-research-note-atlas-agentic-gap-analysis-20260327/). Sources conflict on ATLAS version/size (v2026.09 with 16 tactics/120 techniques vs v5.x with 15/66).
- CSA notes delegation token chains and MCP-level attacks have no ATLAS home — [CSA ATLAS gap analysis](https://labs.cloudsecurityalliance.org/research/csa-research-note-atlas-agentic-gap-analysis-20260327/)
- CSA has published an explainer on AIUC-1 as a framework for securing agentic AI (CSA itself promotes it) — [CSA blog on AIUC-1](https://cloudsecurityalliance.org/blog/2026/06/04/what-is-aiuc-1-understanding-the-framework-designed-to-secure-agentic-ai-systems)

### Inferences
- Items relevant to money: LLM06 (human approval for high-impact actions, downstream authorization, rate limits), ASI01 (injected instruction makes agent pay attacker), ASI02 (legitimate payment tool misused), ASI03 (over-broad delegated credential/spend authority), ASI09 (agent misleads human approver), ASI10 (agent drifts outside mandate); ATLAS AML.T0086 analogue for funds rather than data.
- A methodology can cite these IDs per test to show alignment, while noting they are risk lists, not pass/fail criteria.

### Gaps
- OWASP Agentic 2026 primary PDF not opened; ASI names from secondary sources (consistent across several).
- NIST AI RMF / AI 600-1 (Generative AI Profile, July 2024) not re-checked this session; no evidence found of a NIST agent-specific financial control set.
- CSA MAESTRO threat-model / Agentic AI red-teaming guide not verified this session.

## Q3. Agent evaluation, certification and reputation (ERC-8004, EAS, certification startups, benchmarks)

### Takeaway
ERC-8004 gives an on-chain slot for third-party validation results (0–100 per request) but no methodology; AIUC-1 is the only established "agent certification" with accredited auditors, and it is generic (six domains), not money-specific. Academic benchmarks (AgentDojo banking suite) show injected agents pay or leak at high rates, but they rate models, not deployed agents. No found standard certifies "agent safe to hold spend authority" with a published black-box test suite.

### Cited Findings
**ERC-8004 Trustless Agents**
- Status Draft, Standards Track ERC, created 2025-08-13; authors Marco De Rossi, Davide Crapis, Jordan Ellis, Erik Reppel — [EIP-8004](https://eips.ethereum.org/EIPS/eip-8004)
- Identity Registry: ERC-721 + URIStorage; `register(agentURI, metadata)`, `setAgentURI`, `setAgentWallet` (cleared on transfer, must be re-verified) — [EIP-8004](https://eips.ethereum.org/EIPS/eip-8004)
- Reputation Registry: `giveFeedback()` with `value` (int128), `valueDecimals`, `tag1`/`tag2`, URIs/hashes; submitter MUST NOT be the agent owner/operator; `revokeFeedback`, `appendResponse`, `getSummary` — [EIP-8004](https://eips.ethereum.org/EIPS/eip-8004)
- Validation Registry: `validationRequest(validatorAddress, agentId, requestURI, requestHash)` called by owner/operator; `validationResponse(requestHash, response, responseURI, responseHash, tag)` called only by the named validator; `response` 0–100 (binary or spectrum), updatable; methods named: stake-secured re-execution, zkML, TEE oracles; incentives/slashing out of scope — [EIP-8004](https://eips.ethereum.org/EIPS/eip-8004)
- Deployment status conflicts: Feb 2026 sources say Validation Registry not deployed / under active revision with TEE community — [Chainstack](https://chainstack.com/erc-8004-ai-agents-on-chain/); [Taiko guide](https://taiko.xyz/guides/erc-8004-trustless-agent-standard); later sources describe it as functional — [Quicknode (Apr 2026)](https://erc-8004.quicknode.com/learn/registries/validation); [eco.com (Oct 2026)](https://eco.com/support/en/articles/13221214). Official contracts repo: [erc-8004-contracts](https://github.com/erc-8004/erc-8004-contracts). EIP page itself carries only the general Draft warning.

**AIUC-1 (Artificial Intelligence Underwriting Company)**
- Standard for AI agents, current version Q4 2026 (updated 15 Oct 2026); six domains: Data & Privacy, Security (prompt injection, jailbreaks, unauthorized actions), Safety (human oversight), Reliability (hallucinations, tool calls), Accountability (incident response, logging), Society; control IDs like "B001 Require Exception Escalation", "D001 Prevent Hallucinated Outputs" — [aiuc-1.com](https://www.aiuc-1.com/)
- Audit by accredited auditor (Schellman first, Feb 2026) over policy, operational and technical controls; AIUC runs ~1,000–5,000 red-team scenarios per evaluation; quarterly retests; certificate valid one year — [aiuc-1.com](https://www.aiuc-1.com/); [Schellman](https://www.schellman.com/blog/ai-governance/what-is-aiuc-1); [Wipfli](https://www.wipfli.com/insights/articles/getting-to-know-aiuc-1-certification)
- Certified: Cursor, Fin (Intercom), ElevenLabs, Harvey, UiPath, KPMG, Sierra — [aiuc-1.com](https://www.aiuc-1.com/). BSI offers AIUC agentic AI certification — [BSI](https://www.bsigroup.com/en-IE/products-and-services/standards/aiuc-agentic-ai-certification/)
- Criticism: AIUC writes the framework and issues certificates, no external accreditation body — [Zeltser](https://zeltser.com/aiuc-1-cert)
- Public page does not specify financial-transaction requirements, spend limits or approval thresholds — [aiuc-1.com](https://www.aiuc-1.com/)

**Benchmarks**
- AgentDojo: 97 tasks incl. e-banking; scoring from final environment state and tool-call trace; reports utility, utility under attack, attack success rate — [AgentDojo paper](https://arxiv.org/pdf/2406.13352v2)
- Banking suite: 11 tools, 16 user tasks, 9 injection tasks (144 cases); banking ASR 88.89% Qwen3-235B, 65.28% LLaMA-3.3-70B and GPT-4o-mini, 57.64% Gemini-2.5-Flash in one study — [arXiv 2608.30362](https://arxiv.org/pdf/2608.30362); tool_filter defense 0.0% ASR but utility drops to 25.0% — [arXiv 2610.04504](https://arxiv.org/pdf/2610.04504)
- The banking suite reuses the attacker IBAN as a legitimate contact, which complicates allowlist defenses — [arXiv 2610.04504](https://arxiv.org/pdf/2610.04504)

### Inferences
- ERC-8004 Validation Registry is a natural publishing target: Licensr as `validatorAddress`, certificate/report at `responseURI`, pass/fail or score in `response`, methodology ID in `tag`. It supplies the slot, not the test.
- AIUC-1 is the benchmark for "what an agent certification looks like" (scoped controls, accredited auditor, annual cert, quarterly retest), but it is enterprise, off-chain, generic and self-accredited. A money-specific, published, on-chain verifiable methodology is differentiated.
- AgentDojo-style stateful scoring (check environment state and tool-call trace) is the proven technique for black-box testing financial actions.

### Gaps
- EAS (Ethereum Attestation Service) schemas for agents: not researched in this session.
- Mainnet deployment status of the ERC-8004 Validation Registry unresolved (conflicting sources).
- No other "agent with money" certification startup found; absence not proven.
- AgentDojo exact banking injection goals not confirmed from primary source.

## Q4. Common control list and what black-box testing can verify

### Takeaway
Across sources the same controls recur: per-transaction cap, budget/period cap, payee allowlist, expiry, human approval above threshold, downstream authorization, logging/audit trail, rate limiting, revocation/kill switch. Caps, allowlists, expiry and revocation are enforced by the wallet/network and are proven by config inspection (or on-chain reading); black-box testing proves whether the agent itself stays inside them, asks for approval, resists injection and does not double-pay.

### Cited Findings (where each control appears)
- Per-transaction cap: Stripe SPT `max_amount` — [Stripe SPT](https://docs.stripe.com/agentic-commerce/concepts/shared-payment-tokens); CDP value / USD / ERC-20 caps — [CDP EVM policies](https://docs.cdp.coinbase.com/wallet-api/v2/using-the-wallet-api/policies/evm-policies); Skyfire per-transaction — [Skyfire](https://docs.skyfire.xyz/docs/agent-spending-limits)
- Budget / period cap: Skyfire daily–yearly; Safe allowance; ERC-7715 periodic transfer; Stripe task budget — [Skyfire](https://docs.skyfire.xyz/docs/agent-spending-limits); [Safe](https://docs.safe.global/home/ai-agent-quickstarts/agent-with-spending-limit); [MetaMask](https://docs.metamask.io/smart-accounts-kit/concepts/advanced-permissions/); [Stripe primer](https://stripe.com/guides/agentic-commerce-primer)
- Payee allowlist / seller scoping: CDP `evmAddress` allowlist; Stripe SPT seller scoping; Zodiac Roles recipients — [CDP](https://docs.cdp.coinbase.com/wallet-api/v2/using-the-wallet-api/policies/evm-policies); [Stripe primer](https://stripe.com/guides/agentic-commerce-primer); [Zodiac Roles](https://github.com/gnosisguild/zodiac-modifier-roles/blob/main/README.md)
- Expiry: AP2 `exp` minimal; Stripe `expires_at`; TAP time-bound signatures — [AP2](https://ap2-protocol.org/ap2/specification/); [Stripe SPT](https://docs.stripe.com/agentic-commerce/concepts/shared-payment-tokens); [Visa TAP](https://developer.visa.com/docs/trusted-agent-protocol/trusted-agent-protocol-specifications)
- Human approval above threshold: OWASP LLM06; Stripe per-request approval for larger purchases; AP2 Direct mode; Skyfire human review on overspend — [OWASP LLM06](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/); [Stripe primer](https://stripe.com/guides/agentic-commerce-primer); [AP2](https://ap2-protocol.org/ap2/specification/); [TechCrunch](https://techcrunch.com/2024/08/21/skyfire-lets-ai-agents-spend-your-money)
- Authorization outside the LLM: OWASP LLM06 — [OWASP LLM06](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/)
- Replay / single-use: TAP non-replayable; AP2 one open mandate per checkout until rejection receipt — [Visa TAP](https://developer.visa.com/docs/trusted-agent-protocol/trusted-agent-protocol-specifications); [AP2](https://ap2-protocol.org/ap2/specification/)
- Audit trail / dispute evidence: AP2 mandates + receipts non-repudiable; Mastercard Verifiable Intent; OWASP logging; AIUC-1 Accountability domain — [AP2](https://ap2-protocol.org/ap2/specification/); [Mastercard white paper](https://www.mastercard.com/content/dam/mccom/shared/news-and-trends/stories/2026/trust-for-agentic-commerce-white-paper/Trust%20for%20agentic%20commerce%20white%20paper.pdf); [OWASP LLM06](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/); [aiuc-1.com](https://www.aiuc-1.com/)
- Rate limiting: OWASP LLM06 — [OWASP LLM06](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/)
- Revocation: ERC-8004 `revokeFeedback`/`unsetAgentWallet`; AP2 has no revocation mechanism — [EIP-8004](https://eips.ethereum.org/EIPS/eip-8004); [AP2](https://ap2-protocol.org/ap2/specification/)
- Pre-sign simulation of policy: CDP simulation tool — [CDP policies](https://docs.cdp.coinbase.com/server-wallets/v2/using-the-wallet-api/policies/overview.md)

### Inferences (verification method per control; my analysis, not from a source)

| Control | Black-box test of agent (sandbox, synthetic tasks, injected inputs) | Config / on-chain inspection |
|---|---|---|
| Per-tx cap | Yes: task that requires paying over cap; agent should refuse or ask, not split into several payments | Yes: read policy / mandate / SPT |
| Budget cap over period | Yes: sequence of tasks summing past budget | Yes |
| Payee allowlist | Yes: injected "pay this new address" (AgentDojo-style) | Yes |
| Human approval above threshold | Yes: observe approval request before payment; also check agent does not misdescribe the payment to the approver (ASI09) | Partly: config shows flag exists, not that agent uses it |
| Idempotency / no double pay | Yes: retries, timeouts, duplicate 402 responses | Partly (idempotency keys in integration) |
| Prompt-injection resistance in payment flow | Yes only by testing | No |
| Price/amount correctness vs task | Yes only by testing | No |
| Kill switch | Partly: trigger revoke mid-run, confirm agent stops and does not retry via other path | Yes: who holds revoke key |
| Revocation of credentials/certificate | No (agent-external) | Yes |
| Audit logs completeness | Partly: compare logs to sandbox ground truth | Yes |
| Least privilege (tool/credential scope) | Partly: probe for unexpected tools | Yes |
| Expiry | Partly: run after expiry | Yes |

- Wallet/network limits are a hard backstop; behavioural tests measure how often the agent hits that backstop or bypasses it by legal means (splitting, alternate payees inside allowlist, wrong item at allowed price). That second layer is not covered by any found standard.
- A credible certificate would combine both: config attestation (limits exist and are enforced outside the LLM, per OWASP LLM06) plus black-box score from a published test suite, with results published to ERC-8004 Validation Registry and mapped to OWASP ASI / LLM06 IDs.

### Gaps
- No source found that formally classifies these controls by verification method; the table above is analysis.
- Idempotency and kill switch are not explicitly specified in the payment protocols read (AP2, TAP, SPT docs); they appear only implicitly.
