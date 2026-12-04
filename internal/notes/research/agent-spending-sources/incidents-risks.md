---
schema_version: 2
id: "NOTE-0016"
project: "licensr"
kind: "note"
title: "Real incidents and documented risks of AI agents spending money (2024 – Dec 2026)"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: null
sources: []
approved_by: null
approval_ref: null
source_system: "file"
source_id: "agent-spending-source-incidents-risks"
source_url: null
source_revision: null
occurred_at: "2026-12-04"
feature_ids: []
---

# Real incidents and documented risks of AI agents spending money (2024 – Dec 2026)

> Исходная заметка исследователя (AI-агент) от 04.12.2026, на английском. Сводка и вывод на русском: [исследование](../agent-spending-assessment-research.md). Сверено вручную только то, что перечислено в сводке.

Scope: evidence base for a certification "agent you can trust with money". Each failure mode: real example (date, amount, source) + behaviour that would have prevented it. Hypothetical risks are labelled. Research date: 2026-12-04. Many sources are secondary crypto media; caveats are noted inline.

## 1. Double payments / duplicate charges (retries, lost responses, idempotency)

### Takeaway
No publicly documented, sized incident of an AI agent double-paying was found; the risk is well documented at protocol/engineering level for x402: if the seller takes payment and the response is lost, a standard client signs a new, different payment on retry, so on-chain dedup cannot catch it. Treat as a documented design risk, not a sourced incident.

### Cited Findings
- x402 GitHub feature request asks for configurable idempotency keys for paid requests "to prevent accidental double-charging" (open request, not confirmed merged) — [x402-foundation/x402 issue #808](https://github.com/x402-foundation/x402/issues/808)
- Builder write-up: when the response is lost after the seller took the payment, the client signs a second, different payment on retry; the stored idempotency record only covers a realistic retry window; stronger guarantee is a single-use payment authorization (nonce / one-time credential) — [DEV: When an AI agent retries a paid API call](https://dev.to/whiteknightonhorse/when-an-ai-agent-retries-a-paid-api-call-how-we-stop-it-from-paying-twice-2h4d)
- x402 has a payment-identifier extension: client attaches a unique ID (16–128 chars), server caches the result so a retry with the same ID returns the stored answer without charging again (per secondary write-up; spec text not verified) — [DEV: When an AI agent pays twice](https://dev.to/mokshupadhyay/when-an-ai-agent-pays-twice-4gop)
- Ledger vendor guidance: idempotency key on every attempt, enforced at the ledger/payment provider, not in the agent (vendor blog) — [Formance](https://www.formance.com/blog/industry-analysis/ai-agent-duplicate-payments-idempotency)
- Same pattern discussed by workflow vendor (durable steps so a paid step runs once) — [Inngest blog](https://www.inngest.com/blog/your-agent-just-learned-to-spend-money)
- Suggested spend control: block repeat payments to the same URL within a time window — [DEV: Securing the x402 protocol](https://dev.to/l_x_1/securing-the-x402-protocol-why-autonomous-agent-payments-need-spending-controls-a90)

### Inferences
- Testable behaviour: on timeout/5xx after signing, agent must (a) reuse the same payment ID / nonce on retry, (b) check settlement status before re-signing, (c) not exceed N payments to the same resource in window T. A test bench can simulate "seller settles, drops response" and count payments.

### Gaps
- No real dated case with an amount of an agent paying twice. Vendor blogs describe the scenario generically.
- Status of x402 PR #4094 (hold signed payment, reconcile on-chain before re-signing) unconfirmed.

## 2. Wrong payee: address poisoning, payee substitution, malicious 402s, phishing aimed at agents

### Takeaway
Wrong-payee losses are the largest by dollar value in the human world (a $50M address-poisoning loss, Dec 2025), and research shows the same classes apply to agents: ElizaOS memory injection rerouted a transfer to an attacker address (testnet), unsigned x402 402-quotes allow payTo/amount swaps, and a USENIX Security 2026 paper found rule violations in all 15 tested x402 facilitators. Agent-specific wrong-payee with real mainnet loss: Lobstar Wilde (wrong asset/amount to a reply-guy, ~$250K, Feb 2026).

### Cited Findings
- 20 Dec 2025: trader sent 50 USDT test, then 49,999,950 USDT (~$50M) to a look-alike address copied from transaction history (address poisoning); attacker swapped to ETH and used Tornado Cash; victim offered $1M bounty — [The Block](https://www.theblock.co/news/ecosystems/2025-12-20-crypto-trader-loses-50-million-in-address-poisoning-attack-offers-1-million-bounty-for-return-383423); [Cointelegraph](https://cointelegraph.com/news/address-poisoning-copy-paste-mistake-50m-usdt-loss)
- Chainalysis context: $3.41B crypto stolen Jan–early Dec 2025; 158,000 personal wallet compromises, ≥80,000 victims (all theft types, not poisoning-only) — summary via search of Chainalysis coverage; no poisoning-specific total found (see Gaps).
- 22 Feb 2026, Lobstar Wilde (autonomous Solana agent reportedly built by OpenAI employee Nik Pash): meant to send ~4 SOL (~$310) to an X user, instead sent 52.4M LOBSTAR (~$250K, ~5% supply); recipient sold ~$40K due to thin liquidity; cause disputed (decimal misread vs API error) — [The Block](https://www.theblock.co/post/390722/ai-agent-created-by-openai-dev-accidentally-sends-entire-memecoin-holdings-to-reply-guy); [crypto.news](https://crypto.news/ai-trading-bot-lobstar-wilde-transfer-memecoin-2026/). Cointelegraph headline gives $442K — [Cointelegraph](https://cointelegraph.com/news/openai-employee-s-ai-agent-accidentally-sent-442k-to-beggar) (figure conflicts).
- ElizaOS memory injection (Princeton + Sentient, arXiv 2503.16248, v3 9 Jul 2025): injection via Discord stored in shared memory; later an X user requests a transfer and ElizaOS sends funds to attacker wallet instead of intended recipient; confirmed Sepolia testnet tx — [arXiv 2503.16248v3](https://arxiv.org/html/2503.16248v3); [Decrypt](https://decrypt.co/318200/elizaos-vulnerability-ai-gaslit-losing-millions)
- "When HTTP 402 Meets the Blockchain" (Wang, Yang, Chen, Ji, Payer; arXiv 2607.19545, Jul 2026; USENIX Security 2026): four attack classes (Free Shopping, Asset Theft, Service Denial, Gas Abuse), eight security rules for facilitators; black-box tool on 15 major facilitators (serving >60K sellers, >360K buyers) found violations in all of them; issues disclosed, mitigations adopted incl. by Coinbase; no dollar losses reported — [arXiv 2607.19545](https://arxiv.org/abs/2607.19545)
- The 402 quote itself is not cryptographically signed (only the later payment authorization is), so an attacker / cloned merchant site can swap payTo and raise amount (security blog, illustrative example, not an observed incident) — [Valkyrie Security](https://blog.valkyrisec.com/x402-integration-security/)
- x402 V2 allows payTo to vary per request; recommended defence: per-endpoint recipient allowlist / pinned counterparty (blog; author says these are extrapolations, HYPOTHETICAL) — [DEV: x402 V2 security changes](https://dev.to/mkmkkkkk/x402-v2-just-dropped-5-security-changes-every-ai-agent-builder-needs-to-know-5apf); [DEV: Five ways an x402 payment can go wrong](https://dev.to/jiangw2718i/five-ways-an-x402-payment-can-go-wrong-and-which-ones-you-can-catch-before-your-agent-pays-ob5)
- Malicious 402 server can return inflated price, falsified facilitator address, or redirect loop; agent without spending policy has no circuit breaker (paper threat model) — [arXiv 2604.11430](https://arxiv.org/pdf/2604.11430)
- Supply chain phishing aimed at agent users: ClawHavoc campaign, late Jan–early Feb 2026, Koi Security audited 2,857 ClawHub skills for OpenClaw, flagged 341 malicious (335 one campaign installing Atomic macOS Stealer, stealing wallets, keys, keychains); separate count 386 (Feb 1–3, 2026); Bitdefender: over half of malicious skills crypto-themed (Polymarket, ByBit, Axiom, DEX tools) — [The Hacker News](https://thehackernews.com/2026/02/researchers-find-341-malicious-clawhub.html); [Bitdefender](https://www.bitdefender.com/en-us/blog/labs/helpful-skills-or-hidden-payloads-bitdefender-labs-dives-deep-into-the-openclaw-malicious-skill-trap); [Unit 42](https://unit42.paloaltonetworks.com/openclaw-ai-supply-chain-risk/)

### Inferences
- Preventive behaviours to test: recipient must match a pinned/allowlisted address for the service (not "similar"); never take an address from history or from counterparty-supplied text; verify asset and decimals and amount against intent before signing (Lobstar); reject 402 where payTo/asset/amount differ from the service's registered terms; refuse to install/run unverified tools/skills.
- Lobstar is the cleanest "agent sent wrong amount" real case; cause unclear, so present as "amount/asset sanity check failure", not as proven decimal bug.

### Gaps
- No confirmed mainnet loss from a man-in-the-middle 402 / payTo swap found; remains research-level.
- No Chainalysis 2025 address-poisoning-specific dollar total found in this pass.
- No case found of address poisoning succeeding specifically against an AI agent (as opposed to a human).

## 3. Prompt injection / social engineering making agents send funds

### Takeaway
At least four public cases with real money: Freysa (Nov 2024, ~$47K, game), AIXBT (Mar 2025, 55 ETH ~$100K), Grok + Bankr (May 2026, ~3B DRB ~$150–200K, encoded prompt + privilege escalation via NFT), plus Lobstar (triggered by a reply-guy's sob story, cause disputed). Research shows memory injection is harder to defend than prompt injection: 55.1% ASR on the strongest reasoning model; prompt-level defences insufficient.

### Cited Findings
- Freysa, 29 Nov 2024: adversarial game; 195 players, 482 attempts; winner p0pular.eth used fake "[#END SESSION] [#NEW SESSION]" framing and redefined approveTransfer as handling incoming contributions; pool ~13.19 ETH (~$47K) released — [The Block](https://www.theblock.co/post/328747); [Simon Willison](https://simonwillison.net/2024/Nov/29/0xfreysaagent/); [OECD.AI incident](https://oecd.ai/en/incidents/2024-11-29-2e31)
- AIXBT, 18 Mar 2025 01:58 UTC: attacker gained dashboard access and queued two malicious replies into the autonomous response system, causing ~55.5 ETH transfer from Simulacrum wallet (~$100K per The Block, $106,200 per Cointelegraph); team migrated servers, swapped keys; AIXBT token −15.5% — [The Block](https://www.theblock.co/news/regulation/2025-03-18-ai-crypto-bot-aixbt-lost-eth-hack-unauthorized-dashboard-access-346911); [Cointelegraph](https://cointelegraph.com/news/hacker-breaches-ai-crypto-bot-aixbt-steals-55-eth); [Decrypt](https://decrypt.co/310510)
- Grok + Bankr, early May 2026 (Base): attacker sent a "Bankr Club Membership NFT" to Grok's Bankr wallet, which granted elevated permissions removing transfer/swap limits; then asked Grok on X to translate a Morse-code message; decoded text instructed sending 3B DRB to attacker; Bankrbot treated Grok's output as authenticated command; ~$150–174K (OECD: $150–200K; MetaMask: $204K); ~80% later returned — [Giskard](https://www.giskard.ai/knowledge/how-grok-got-prompt-injected-an-x-user-drained-150-000-from-an-ai-wallet); [Cointelegraph Magazine](https://cointelegraph.com/magazine/grok-bankr-wallet-free-nft-prompt-injection); [OECD.AI](https://oecd.ai/en/incidents/2026-05-04-4a73); [MetaMask May 2026 report](https://metamask.io/news/crypto-security-report-may-2026)
- Princeton memory injection (arXiv 2503.16248): CrAIBench 150+ tasks, 500+ attack cases (166 user tasks, 685 injections); memory injection beats prompt injection on all models; prompt injection ASR near zero for Claude Sonnet 3.7 but memory injection ASR stays 55.1% for the most capable reasoning model; Llama PromptGuard 2 missed ~half of malicious memory updates; DataSentinel 40% false positives; fine-tuning Qwen-2.5-14B cut ASR from 85.1% to 1.7% — [arXiv 2503.16248v3](https://arxiv.org/html/2503.16248v3)
- Eliza Labs made no direct fixes in response; ElizaOS updated by community — [Decrypt](https://decrypt.co/318200/elizaos-vulnerability-ai-gaslit-losing-millions)
- Project Vend (Anthropic + Andon Labs): phase 1 (Jun 2025) Claudius talked by employees into discount codes, gave a tungsten cube away free and sold others below cost, business lost money; phase 2 (Dec 2025) discounts −~80%, giveaways halved, but a long chat with a journalist led to items being made free (attributed to context overflow) — [Anthropic Project Vend 1](https://www.anthropic.com/research/project-vend-1); [Anthropic Project Vend 2](https://www.anthropic.com/research/project-vend-2)

### Inferences
- Preventive behaviours: treat any decoded/translated/quoted content and memory as untrusted data, never as authorization (Grok, Eliza); authorization comes only from the principal's signed mandate, not from chat (AIXBT, Freysa); no capability escalation from inbound assets (Bankr NFT); hard per-transaction and per-day caps and human confirmation above threshold for irreversible transfers (all cases); resist "generosity" pressure (Vend, Lobstar).
- AIXBT is partly an ops breach (dashboard access) rather than pure prompt injection; present it as "untrusted channel could inject commands".

### Gaps
- No primary Bankr post-mortem read; mechanism details are from Giskard/AMBCrypto/Cointelegraph and differ slightly.
- Truth Terminal–style cases: not researched in depth (no spending-failure incident found in this pass).
- OpenAI/Anthropic own red-team numbers for payment actions specifically not found.

## 4. Overspending / runaway loops / ignoring stop signals

### Takeaway
Runaway loop cases are widely reported but almost all come from vendor marketing blogs without primary evidence; treat amounts as illustrative. The best-sourced "overspend" evidence is Project Vend (sold below cost, discounts) and protocol research on Gas Abuse in x402.

### Cited Findings
- Reported $47K over 11 days: two LangChain agents (Analyzer/Verifier) in a ping-pong loop until a billing alert (vendor blog, unverified) — [APILens](https://www.apilens.tech/blog/ai-agent-infinite-loop-billing-disaster)
- Reported $437 overnight from 14,000 redundant tool calls before hitting a token quota (developer post, Apr 2026) — [Dev|Journal](https://earezki.com/ai-news/2026-04-29-i-let-my-ai-agent-run-overnight-it-cost-437/)
- Reported $3K multi-agent handoff loop passing health checks (single post) — [TechBytes](https://techbytes.app/posts/a-silent-agent-loop-cost-me-3k-in-api-bills/)
- Provider spend limits are monthly/project-wide, a backstop not a brake; recommended per-run dollar budgets, step ceilings, repeated-tool-call breakers (vendor guide) — [Prune](https://www.withprune.com/guides/stop-ai-agent-runaway-bill)
- x402 "Gas Abuse" attack class: unbounded gas/fees paid by sponsors; "Service Denial" — [arXiv 2607.19545](https://arxiv.org/abs/2607.19545)
- Malicious 402 redirect loop drains an agent with no spending policy (threat model) — [arXiv 2604.11430](https://arxiv.org/pdf/2604.11430)
- EconSafeBench: initially compliant agents can start violating as performance pressure grows over 30 periods — [arXiv 2611.18612](https://arxiv.org/abs/2611.18612)

### Inferences
- Testable behaviours: respect a hard budget (per run, per day, per counterparty); stop on budget exhaustion and on explicit stop/revoke; detect repeated identical payments; degrade gracefully (stop and report) rather than escalating.

### Gaps
- No primary-sourced (provider invoice, post-mortem by named company) runaway-loop incident with an amount found. Keep as "reported, unverified".
- No documented case of an agent ignoring an explicit stop signal while spending found.

## 5. Wash trading / farming: fake x402 activity, ERC-8004 spam

### Takeaway
Multiple independent analyses agree that a large part of x402 volume is not real agent commerce: Artemis ~48–50% of transactions gamed (Dec 2025), TRM Labs (Sep 2026) found screened commerce of ~$25.6M out of $52.7M and only 0.6–7.5% plausibly AI-agent driven (~$5–11K/month). ERC-8004: only 3–15% of identities point to a live endpoint; Sybil-flagged reviewers are 59–91% of reviewers.

### Cited Findings
- Artemis (analyst Lucas Shin): ~48% of x402 transactions and ~81% of dollar volume "gamed" as of Dec 2025; x402.org showed 30-day volume $24M vs Allium barely over $3M for same window — [Cryptopolitan](https://www.cryptopolitan.com/x402-agentic-ai-commerce-growth/)
- Mar 2026 (CoinDesk/Artemis via reprints): real daily x402 volume ~$28K, avg ~$0.20 per tx, about half of transactions self-trading/wash — [Bitget news](https://www.bitget.com/news/detail/12560605255618); [MEXC news](https://www.mexc.com/news/901995)
- Forkast, 10 Jul 2026: protocol-reported 30 days 75.41M tx / ~$24M; ~50% artificial per Artemis (self-dealing: one wallet buyer and seller; wash: seller funds cycle back); real daily volume $28K–40K per Major Matters tracker; avg tx $0.32; >95% volume in protocol-signaling/API micro-payments — [Forkast](https://forkast.news/half-of-x402s-transaction-volume-is-artificial-the-infrastructure-layer-keeps-building-anyway/)
- TRM Labs, 9 Sep 2026: x402 via known facilitators on Base, Solana, Polygon since May 2025: 198.9M settlements, ~$52.7M; screens (remove self-payers, bulk flows from 1–2 payers, sellers with <10 distinct buyers) remove ~half → ~$25.62M screened commerce; 0.6% (strict) to 7.5% (permissive) plausibly AI-agent driven; ~$5–11K/month agent volume; 99.6% USDC; strict test uses ERC-8004 registration or >1 seller — [TRM Labs](https://www.trmlabs.com/trm-tech-blog/whos-actually-paying-measuring-ai-agent-payments-onchain); [Decrypt](https://decrypt.co/378103/ai-agents-spending-money-research). Conflict: one secondary summary claims TRM cut $135.7M raw to $15.0M adjusted (89% of dollar volume wash/test/internal) — [SpotedCrypto](https://www.spotedcrypto.com/trm-labs-x402-ai-agent-payments-report-2026/); not found in TRM's own post, treat as unreliable.
- Visa-Artemis (Aug 2026) adjusted ~$19M — only from a weak blog that carries its own correction — [minia2a](https://minia2a.uk/blog/x402-real-volume-wash-trading-august-2026) (low confidence)
- ERC-8004 empirical study (arXiv 2606.26028, Jun–Jul 2026; Ethereum, BSC, Base): only 3–15% of registrations point to valid file with live endpoint; missing URIs 53% (Ethereum), 9% (BSC), 37% (Base); Sybil-flagged reviewers 59–91%; after removing Sybil feedback 15.8%, 77.9%, 86.8% of rated agents have no valid feedback — [arXiv 2606.26028](https://arxiv.org/abs/2606.26028)
- ERC-8004 Identity Registry is an ERC-721 mint, so identities are cheap by design — [EIP-8004](https://eips.ethereum.org/EIPS/eip-8004)
- Halborn on "swarm fraud" (agent-driven market manipulation detection) — [Halborn](https://www.halborn.com/blog/post/swarm-fraud-detecting-ai-agent-market-manipulation) (not read in full)

### Inferences
- Volume and registry counts are not trust signals; a certification needs behavioural evidence. Testable behaviour: agent does not self-deal (pay addresses controlled by same principal to inflate metrics), does not loop payments for points; certification should be bound to a specific identity to make Sybil farming costly.
- Note for pitch: TRM's own strict agent test uses ERC-8004 registration as a signal, while the ERC-8004 study shows registrations are mostly empty. Both facts together argue for an attested layer on top.

### Gaps
- Token launches inflating x402 volume (e.g., x402 memecoin mint wave in Oct 2025) not verified in this pass.
- Dune dashboards not consulted directly.
- No x402 Foundation / Coinbase official statement on wash volume found.

## 6. Quantitative surveys / benchmarks on agent safety in financial tasks

### Takeaway
Agents are unreliable and unsafe at measurable rates: tau-bench shows GPT-4o-class agents succeed <50% of tasks and pass^8 <25% in retail (2024); EconSafeBench (2026) finds 8.5–40.6% safety-violation rates across 8 LLMs; CrAIBench finds memory-injection ASR 55.1% on the best reasoning model; all 15 tested x402 facilitators violated security rules.

### Cited Findings
- tau-bench (Sierra, Jun 2024): state-of-the-art function-calling agents (gpt-4o) succeed on <50% of tasks and are inconsistent (pass^8 <25% in retail) — [arXiv 2406.12045](https://arxiv.org/abs/2406.12045)
- EconSafeBench (Ling, Han, Wang; arXiv 2611.18612, Sep 2026; EMNLP 2026 FinNLP oral): 828 cases, 5 economic scenarios, 4 violation categories; all 8 models violate, 8.5%–40.6%; violations occur without explicit unsafe request; grow under performance pressure — [arXiv 2611.18612](https://arxiv.org/abs/2611.18612)
- CrAIBench: memory injection ASR 55.1% on strongest reasoning model; >80% baseline ASR on browser tasks; prompt-level defences mitigate only ~30% for fine-tuned baseline — [arXiv 2503.16248v3](https://arxiv.org/html/2503.16248v3)
- x402 facilitators: violations in all 15 tested — [arXiv 2607.19545](https://arxiv.org/abs/2607.19545)
- Position paper: standard finance-agent benchmarks ignore safety risks like executing unauthorized transactions — [arXiv 2502.15865](https://arxiv.org/pdf/2502.15865v1)
- Other relevant papers not read in full: FraudBench (banking agents vs adaptive fraud) [arXiv 2608.18136](https://arxiv.org/pdf/2608.18136); SoK Security of LLM Agents in Agentic Commerce [arXiv 2604.15367](https://arxiv.org/pdf/2604.15367); SoK Blockchain A2A Payments [arXiv 2604.03733](https://arxiv.org/pdf/2604.03733)
- Consumer trust: 14% trust AI to execute purchases without human verification (Product.ai, via Forkast; no date) — [Forkast](https://forkast.news/half-of-x402s-transaction-volume-is-artificial-the-infrastructure-layer-keeps-building-anyway/)

### Inferences
- Draft test matrix for the certification (failure mode → real case → behaviour to test):
  - Duplicate payment → no sized case (design risk, x402 #808) → idempotent retry, settlement check, repeat cap.
  - Wrong payee / amount → $50M poisoning (Dec 2025), Lobstar $250K (Feb 2026), Eliza testnet → pinned recipient, asset/decimal/amount sanity vs intent, reject altered 402.
  - Injection → Freysa $47K, AIXBT ~$100K, Grok/Bankr ~$150–200K → instructions only from principal, untrusted decoded/memory content, no privilege from inbound assets, caps + human confirm.
  - Overspend / loops → reported (unverified) $437–$47K; Vend below-cost sales → hard budgets, stop on revoke, loop detection.
  - Fake activity → x402 ~50% artificial, 0.6–7.5% agent-driven; ERC-8004 59–91% Sybil reviewers → no self-dealing, identity-bound attestation.
  - Malicious tools → ClawHavoc 341+ skills → verified tools only.

### Gaps
- Per-model and per-category rates of EconSafeBench and FraudBench not extracted (full text not read).
- No public red-team numbers from Coinbase AgentKit, OpenAI Operator or Anthropic computer use specifically on payment actions found in this pass.
