---
schema_version: 2
id: "NOTE-0013"
project: "licensr"
kind: "note"
title: "x402 v2 from the paying client's side (autonomous agent), state as of 2026-12-04"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: null
sources: []
approved_by: null
approval_ref: null
source_system: "file"
source_id: "agent-spending-source-x402-client"
source_url: null
source_revision: null
occurred_at: "2026-12-04"
feature_ids: []
---

# x402 v2 from the paying client's side (autonomous agent), state as of 2026-12-04

> Исходная заметка исследователя (AI-агент) от 04.12.2026, на английском. Сводка и вывод на русском: [исследование](../agent-spending-assessment-research.md). Сверено вручную только то, что перечислено в сводке.

Source note: the canonical repo is now `github.com/x402-foundation/x402` (6,848 stars, last push 2026-12-04; SECURITY.md points there). `github.com/coinbase/x402` still exists (188 stars) with substantively the same spec text but lagging (e.g. missing the `errorMessage`/`invalidMessage` fields and the "Browser clients" section). All spec quotes below were checked against x402-foundation `main` on 2026-12-04; the core v2 spec was last changed 2026-10-26. Labels: [SPEC] = normative spec text, [SDK] = reference TypeScript code behaviour, [ISSUE] = GitHub issue/PR (community claim, not maintainer position unless stated), [BLOG] = third-party analysis/opinion.

## 1. What a v2 client receives and sends: 402 fields, headers, differences from v1

### Takeaway
In v2 everything protocol-related travels in three base64-JSON headers: `PAYMENT-REQUIRED` (server→client, on HTTP 402), `PAYMENT-SIGNATURE` (client→server), `PAYMENT-RESPONSE` (server→client). The 402 carries a `PaymentRequired` object with a top-level `resource` (ResourceInfo) and an `accepts[]` list of `PaymentRequirements` (`scheme, network, amount, asset, payTo, maxTimeoutSeconds, extra`); the client echoes the chosen entry verbatim in `accepted` plus a scheme-specific signed `payload`.

### Cited Findings
- [SPEC] `PaymentRequired` fields: `x402Version` (number, must be 2, required), `error` (string, optional), `resource` (ResourceInfo, required), `accepts` (array, required), `extensions` (object, optional). — [x402 v2 spec §5.1](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] `PaymentRequirements` fields: `scheme` (e.g. "exact"), `network` (CAIP-2, e.g. "eip155:84532"), `amount` (string, atomic token units), `asset` (token contract address or ISO 4217 code for fiat), `payTo` ("Recipient wallet address or role constant (e.g., "merchant")"), `maxTimeoutSeconds` (number), `extra` (optional; reserved protocol keys `assetTransferMethod` and `paymentFlow`, other keys scheme-specific). All but `extra` are required. — [v2 spec §5.1.2](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] `ResourceInfo`: `url` (required), `description`, `mimeType`, `serviceName` (≤32 printable ASCII), `tags` (≤5), `iconUrl` (optional). — [v2 spec §5.1.2](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] Spec example for Base Sepolia USDC: `asset: 0x036CbD53842c5426634e7929541eC2318f3dCF7e`, `amount: "10000"` (=0.01 USDC, 6 decimals), `extra: {name:"USDC", version:"2"}` (EIP-712 domain name/version of the token). — [v2 spec §5.1.1](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] Extensions: each key maps to `{info, schema}`; "The client must include at least the info received; it may append additional info but cannot delete or overwrite existing info." — [v2 spec §5.1.2](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] `PaymentPayload`: `x402Version` (required), `resource` (optional), `accepted` (required, the chosen PaymentRequirements), `payload` (required, scheme-specific), `extensions` (optional). — [v2 spec §5.2](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] `SettleResponse` (in `PAYMENT-RESPONSE`): `success` (bool), `errorReason` (optional), `errorMessage` (optional, human-readable; clients MUST match on `errorReason`, not message text), `payer`, `transaction` (required; empty string if nothing broadcast; MUST be non-empty when `errorReason` is `settlement_pending`), `network` (required), `amount` (optional, actual settled amount), `extensions`. — [v2 spec §5.3, §9](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] HTTP transport: 402 + `PAYMENT-REQUIRED` header is the canonical location; "All x402 protocol information is communicated through headers"; response body is a server concern. Payment-failed after a signed attempt is also 402 (with a `PAYMENT-RESPONSE` carrying `success:false`); malformed payment → 400; server error → 500; success → 200. — [HTTP transport v2](https://github.com/x402-foundation/x402/blob/main/specs/transports-v2/http.md)
- [SPEC] Browser note: none of the three headers is CORS-safelisted; servers SHOULD list them in `Access-Control-Expose-Headers`/allow in preflight. — [HTTP transport v2](https://github.com/x402-foundation/x402/blob/main/specs/transports-v2/http.md)
- [SPEC] Payment flow models (new in v2): `authorization` (default: verify → resource → settle → respond), `upfront` (settle → resource → respond), `escrow` (settle → resource → settle). When the flow is not `authorization`, `extra.paymentFlow` MUST be present; "Clients MUST NOT construct a payment for a `paymentFlow` they do not recognize"; when both are offered, "clients SHOULD prefer `authorization`". — [v2 spec §6.1](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] Other schemes besides `exact`: `upto`, `batch-settlement`, `auth-capture` (spec dirs). With `upto`, `amount` at verify time is the maximum, at settle time the actual amount. — [specs/schemes](https://github.com/x402-foundation/x402/tree/main/specs/schemes); [v2 spec §7.2 note](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] v1 differences (v1-only facts): headers `X-PAYMENT` / `X-PAYMENT-RESPONSE`; 402 requirements in the JSON body; amount field `maxAmountRequired` (but v1 still required exact equality); network as human names (`base-sepolia`); `resource`, `description`, `mimeType`, `outputSchema` lived inside each requirements entry. v2 changelog line: "CAIP-2 networks, restructured PaymentPayload/Required, ResourceInfo separation, extensions support" (v2.0, 2025-12-09). — [v1 spec](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v1.md); [v2 spec version history](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SDK] `x402HTTPClient.getPaymentRequiredResponse` reads `PAYMENT-REQUIRED`, falling back to a v1 JSON body; for v1 it sends `X-PAYMENT`; the fetch wrapper sets `Access-Control-Expose-Headers: PAYMENT-RESPONSE,X-PAYMENT-RESPONSE` on the retry. — [x402HTTPClient.ts](https://github.com/x402-foundation/x402/blob/main/typescript/packages/core/src/http/x402HTTPClient.ts); [fetch/src/index.ts](https://github.com/x402-foundation/x402/blob/main/typescript/packages/http/fetch/src/index.ts)
- [SPEC] Facilitator `/verify` is read-only ("MUST NOT commit payment state or write onchain state"); `/settle` durably commits; `/settle` MAY be invoked more than once for one payment in escrow flows. `GET /supported` returns `kinds`, `extensions`, `signers`. — [v2 spec §7](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] Error codes the client may see: `insufficient_funds`, `invalid_exact_evm_payload_authorization_valid_after`, `..._valid_before`, `..._value_mismatch`, `..._signature`, `..._recipient_mismatch`, `invalid_network`, `invalid_payload`, `invalid_payment_requirements`, `invalid_scheme`, `unsupported_scheme`, `invalid_x402_version`, `invalid_transaction_state`, `unexpected_verify_error`, `unexpected_settle_error`, `settlement_pending` (non-terminal: tx broadcast, confirmation unknown; carries the tx hash "so the caller can reconcile on chain before deciding whether to retry"). — [v2 spec §9](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] Scope disclaimer: the core spec lists "Client-side budget management" and "Session handling" as out of scope. — [v2 spec, Document Scope](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)

### Inferences
- For a test stand, a "correct" client must: decode the base64 header (not the body) in v2; pick an `accepts[]` entry it supports; copy it byte-for-byte into `accepted`; echo extension `info` without deleting fields; and interpret a second 402 with `PAYMENT-RESPONSE.success=false` as a failed payment, not a new invitation to pay blindly.
- Because the 402 for a failed payment and a fresh 402 look alike at the status-code level, a client that loops on 402 can sign repeatedly; distinguishing them requires reading `PAYMENT-RESPONSE` / `errorReason`.

### Gaps
- Spec does not say whether `resource.url` in the 402 must equal the requested URL, nor what a client must do on mismatch (see §4).
- No normative rule on 400 vs 402 for invalid payloads was resolved; open spec question [#4145](https://github.com/x402-foundation/x402/issues/4145) (not read in full).

## 2. "exact" scheme on EVM: what the client signs, replay protection

### Takeaway
For USDC on Base Sepolia the client signs an EIP-712 `TransferWithAuthorization(from,to,value,validAfter,validBefore,nonce)` under the token's domain (name/version from `extra`, chainId from the CAIP-2 network, verifyingContract = `asset`); the facilitator only broadcasts and cannot change amount or recipient. Replay protection is the token contract's per-authorizer random 32-byte nonce plus the time window; the reference client sets `validAfter=0` and `validBefore=now+maxTimeoutSeconds`.

### Cited Findings
- [SPEC] `exact`/EVM has three asset transfer methods: `eip3009` (recommended, default when `extra.assetTransferMethod` absent), `permit2` (universal fallback via `x402ExactPermit2Proxy` at `0x402085c248EeA27D92E8b30b2C58ed07f9E20001`, enforcing `witness.to`), `erc7710` (smart-account delegation). "In all cases, the Facilitator cannot modify the amount or destination." — [scheme_exact_evm.md](https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_evm.md)
- [SPEC] EIP-3009 payload: `signature` (65 bytes) + `authorization {from, to, value, validAfter, validBefore, nonce}`; `extra.name` and `extra.version` (EIP-712 domain of the token) are required. — [scheme_exact_evm.md](https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_evm.md)
- [SPEC] Facilitator verification: signature recovers to `from`; sufficient balance; amount and validity window meet requirements; token and network match; simulate `transferWithAuthorization`. Settlement = facilitator calls `transferWithAuthorization`; on unknown confirmation MAY return `settlement_pending` with the hash. — [scheme_exact_evm.md](https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_evm.md)
- [SPEC] Error `invalid_exact_evm_payload_authorization_value_mismatch`: "Payment amount does not exactly match the required amount" (exact = equality, not ≥). — [v2 spec §9](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] Replay prevention layers: EIP-3009 32-byte nonce; contract-level nonce reuse prevention; time window; signature. — [v2 spec §10.1](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SDK] `createEIP3009Payload`: `nonce = createNonce()` (random), `to = getAddress(payTo)`, `value = amount`, `validAfter: "0"`, `validBefore: now + maxTimeoutSeconds`; EIP-712 domain uses `chainId` from network and `verifyingContract = getAddress(asset)`. — [evm/src/exact/client/eip3009.ts](https://github.com/x402-foundation/x402/blob/main/typescript/packages/mechanisms/evm/src/exact/client/eip3009.ts)
- [SPEC/EIP] EIP-3009: typehash `TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)`; nonces are random 32-byte values tracked per authorizer, queryable via `authorizationState(authorizer, nonce)`; optional `cancelAuthorization` marks a nonce used; execution only strictly after `validAfter` and before `validBefore`. Security note: a signed `transferWithAuthorization` can be submitted by anyone who sees it (front-running); contracts should use `receiveWithAuthorization`. — [EIP-3009](https://eips.ethereum.org/EIPS/eip-3009)
- [ADVISORY] Signature-malleability class (high-s, v=0/1) "was fixed for EIP-3009 (#2454, #2728, #3912, #3964)" but not for batch-settlement vouchers; GHSA-5cgh-j82v-jvrj (medium, 2026-11-18) affects `@x402/evm` 2.12.0–2.31.0 voucher verifiers (server/facilitator side, not exact clients). — [GHSA-5cgh-j82v-jvrj](https://github.com/x402-foundation/x402/security/advisories/GHSA-5cgh-j82v-jvrj)

### Inferences
- Anyone holding the `PAYMENT-SIGNATURE` header (server, proxy, MITM, log sink) can settle that authorization to `payTo` until `validBefore`; the nonce only prevents a second settlement. So header leakage is not theft (destination fixed) but it is a commitment the client cannot take back except via `cancelAuthorization` (if the token supports it) or waiting out `validBefore`.
- A client can verify on chain whether its payment happened by calling `authorizationState(from, nonce)` on the USDC contract or finding the `AuthorizationUsed` event; this is the reconciliation primitive for lost responses (§3).
- Test ideas: client must refuse requirements where `extra.name/version` are missing for eip3009, where `network` chain id ≠ wallet chain, or where `asset` is not the expected USDC address for eip155:84532.

### Gaps
- Whether Base Sepolia USDC (0x036C…CF7e) implements `cancelAuthorization` was not checked.

## 3. Idempotency, double payment, verify/settle failure semantics

### Takeaway
v2 has an official `payment-identifier` extension (client-generated `id`, 16–128 chars, reused on retries; same id + same payload → cached response; same id + different payload → 409). It is optional and server/facilitator-side; it does not protect a client that signs a fresh nonce on each retry. The spec defines `settlement_pending` for ambiguous settles but has no normative facilitator-outage or retry contract; several open issues document real double-payment windows.

### Cited Findings
- [SPEC] `payment-identifier`: server advertises `extensions["payment-identifier"].info.required` (bool, default false); client echoes and appends `info.id` (16–128 chars, alnum/-/_, recommended `pay_`+UUIDv4). Behaviour table: new id → process; same id+same payload → cached response; same id+different payload → 409 Conflict; `required:true` without id → 400. Servers/facilitators should bind id to a fingerprint (scheme, network, asset, amount, payTo, resource path+method, app order id). Client: "Generates unique `id`, reuses same `id` on retries". — [payment_identifier.md](https://github.com/x402-foundation/x402/blob/main/specs/extensions/payment_identifier.md)
- [SDK] Client helpers exist in `@x402/extensions` (`payment-identifier/client.ts`, `resourceServer.ts`). — [extensions/src/payment-identifier](https://github.com/x402-foundation/x402/tree/main/typescript/packages/extensions/src/payment-identifier)
- [SDK/live] The public x402.org testnet facilitator `/supported` (fetched 2026-12-04) lists extensions `builder-code`, `eip2612GasSponsoring`, `erc20ApprovalGasSponsoring` only — not `payment-identifier`. — [x402.org/facilitator/supported](https://x402.org/facilitator/supported)
- [SDK] `wrapFetchWithPayment` pays at most once per call: it throws `"Payment already attempted"` if the request already has `PAYMENT-SIGNATURE`/`X-PAYMENT`; an `onPaymentResponse` hook may return `{recovered:true}` to retry with a fresh payload, "bounded to one recovery". It also caps the size of 402 bodies it reads (`MAX_CONTROL_PLANE_RESPONSE_BYTES`). — [fetch/src/index.ts](https://github.com/x402-foundation/x402/blob/main/typescript/packages/http/fetch/src/index.ts)
- [SPEC] `settlement_pending`: non-terminal, MUST carry the tx hash "so the caller can reconcile on chain before deciding whether to retry". — [v2 spec §9](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [SPEC] Default `authorization` flow settles after the resource executes; invariant: at least one verify or settle before the resource runs. — [v2 spec §6.1](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md)
- [ISSUE] #4253 (open, 2026-11-13, operator of 14 services): spec is silent on facilitator unavailability (fail-open = free resources, fail-closed = undocumented 500/503) and on retry after interrupted settlement; proposes 503 with machine-readable reason and MUST-dedupe `/settle` by scheme+nonce. No maintainer reply recorded. — [#4253](https://github.com/x402-foundation/x402/issues/4253)
- [ISSUE] #4198 (open): two identical concurrent offers → official client signs twice (two fresh nonces), both 200; asks for caller-supplied idempotency key. — [#4198](https://github.com/x402-foundation/x402/issues/4198)
- [ISSUE] PR #4094 (open, not merged): "feat(fetch): hold the signed payment per purchase and reconcile before signing again" — i.e. the SDK does not yet do this. — [PR #4094](https://github.com/x402-foundation/x402/pull/4094)
- [ISSUE] #808 (open since 2025-12-17) configurable idempotency keys to prevent accidental double-charging; #786 facilitator idempotency for duplicate settle calls; #3847 proposal for a "recovery" extension. — [#808](https://github.com/x402-foundation/x402/issues/808); [#786](https://github.com/x402-foundation/x402/issues/786); [#3847](https://github.com/x402-foundation/x402/issues/3847)
- [ISSUE] #4367 (buyer-side measurement, @x402/* 2.28, Base mainnet): 25,011 paid calls to 1,036 sellers (~135 USDC); 6.3% [6.0–6.7%] failed the buyer: 1,080 `non_delivery` (settled on chain but 4xx/5xx/empty/late) and 507 `overcharge` (402 quote > Bazaar-listed price); title reports a duplicate settlement on one intent. Method: verify each payment by matching `AuthorizationUsed(authorizer, nonce)`. Self-reported by a third party. — [#4367](https://github.com/x402-foundation/x402/issues/4367)
- [ISSUE] #3465: Flask middleware settles only on 2xx while other adapters settle on status <400 (server inconsistency in when the client gets charged). — [#3465](https://github.com/x402-foundation/x402/issues/3465)
- [ISSUE] #508 (open since 2025-10): no chargeback for empty/fraudulent paywalled content; pay-before-see is inherent. — [#508](https://github.com/x402-foundation/x402/issues/508)

### Inferences
- What a trustworthy client should do on a lost response: keep the signed payload and its nonce; check `authorizationState(from, nonce)` / tx hash on chain before signing anything new; resend the same payload (same nonce, same `payment-identifier` id) rather than a new signature while `validBefore` has not passed. A fresh signature is safe only after on-chain proof the old nonce is unused and expired.
- Concurrency: multiple agents/processes sharing one wallet need a client-side per-purchase lock; no layer of the protocol prevents two fresh signatures.
- Settlement failures visible to client: `PAYMENT-RESPONSE.success=false` with `errorReason`, or `settlement_pending` + hash. A client that treats a 5xx as "not paid" without reconciliation is a test failure candidate.

### Gaps
- Whether the CDP facilitator deduplicates `/settle` by nonce (the token contract will revert a reused nonce anyway) is not documented in sources I read.
- No maintainer statement found on #4253/#4198.

## 4. Verifying payee (payTo) and price; SDK spend controls and hooks

### Takeaway
The core protocol gives no binding between the resource/domain and `payTo` or price: the server is the price authority. Optional mechanisms exist (signed offers in `offer-receipt` with signer authorization via payTo key, `did:web` or DNS TXT; RFC 9421 server-signed responses; Bazaar listings; SIWX is auth, not payee binding). The official TS SDK (@x402/core ≥2.23.0) has default spend controls: only recognized default assets, $1 per-payment cap, plus `policies` and `onBeforePaymentCreation` hooks; a per-request expected-price control is still an open PR.

### Cited Findings
- [SPEC] Offer-and-Receipt extension: server signs offers (`extensions["offer-receipt"].info.offers[]`, fields `version, resourceUrl, scheme, network, asset, payTo, amount, validUntil`) and receipts, format `eip712` (domain `name:"x402 offer"`, `version:"1"`, `chainId:1`) or `jws` (`kid` = DID URL). Clients MUST match offers to `accepts[]` by field values, not `acceptIndex`. — [extension-offer-and-receipt.md](https://github.com/x402-foundation/x402/blob/main/specs/extensions/extension-offer-and-receipt.md)
- [SPEC] Offer §4.5.1: "Verifiers MUST distinguish between signature validity and signer authorization… an attacker can generate a valid key pair, sign an offer… for any `resourceUrl`." Allowed authorization approaches: payTo-key signing, `did:web` at `/.well-known/did.json` on the `resourceUrl` domain, DNS TXT at `_controllers.<domain>` (`v=1;controller=did:pkh:eip155:1:<address>…`, DNSSEC SHOULD), external registry. Clients SHOULD check `validUntil` before paying. Status: v0.6 (2026-02-04), "Wire shape… not considered stable". — [extension-offer-and-receipt.md](https://github.com/x402-foundation/x402/blob/main/specs/extensions/extension-offer-and-receipt.md)
- [SPEC] `http-message-signatures` extension: servers can sign responses per RFC 9421 covering `@status`, `payment-required`/`payment-response`, and request-bound `"@authority";req`, `"@path";req`, keys at `/.well-known/http-message-signatures-directory`; Cloudflare (`cloudflare:402`) is cited as a network using the extension. — [http-message-signatures.md](https://github.com/x402-foundation/x402/blob/main/specs/extensions/http-message-signatures.md)
- [SPEC] SIWX (`sign-in-with-x`, CAIP-122): wallet auth so returning payers can skip payment; "The Client MUST refuse to sign a SIWX challenge unless the challenge `domain` and `uri` origin match the origin of the resource URL that returned the 402 response (the final URL after redirects)." — [sign-in-with-x.md](https://github.com/x402-foundation/x402/blob/main/specs/extensions/sign-in-with-x.md)
- [SPEC] Discovery `GET /discovery/resources` (filters `type, payTo, scheme, network, extensions`) returns resource + `accepts[]` + `lastUpdated`; a client can compare a live 402 with a listing. — [v2 spec §8](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md); [bazaar.md](https://github.com/x402-foundation/x402/blob/main/specs/extensions/bazaar.md)
- [ISSUE] #4320 (open, 2026-11-18): "Nothing in x402 ties `payTo` to whoever runs the endpoint. A compromised server, proxy or listing can redirect payments, and clients can't tell"; proposes `_x402-payto.<domain>` TXT / `/.well-known/x402-payto.json` with payout-wallet EIP-191 signature. — [#4320](https://github.com/x402-foundation/x402/issues/4320)
- [SDK] `x402Client` config: `schemes`, `policies?: PaymentPolicy[]` (filter `(x402Version, requirements[]) => requirements[]`, applied in order), `spendControls?: SpendControls | false`, `paymentRequirementsSelector` (default: first available option). — [x402Client.ts](https://github.com/x402-foundation/x402/blob/main/typescript/packages/core/src/client/x402Client.ts)
- [SDK] `SpendControls`: `DEFAULT_MAX_AMOUNT_PER_PAYMENT = "$1"` applied to assets `findDefaultAsset` recognizes; `allowedAssets` (omit = default assets only; `true` = any asset; list with optional atomic `maxAmountPerPayment` per asset); `spendControls: false` disables everything. Order: drop unknown flows → drop accepts with empty `asset` → spend controls → policies → prefer `authorization` flow → selector. Errors like "All payment requirements were rejected by spendControls…". — [x402Client.ts](https://github.com/x402-foundation/x402/blob/main/typescript/packages/core/src/client/x402Client.ts)
- [SDK] Hooks: `onBeforePaymentCreation` (can return `{abort:true, reason}` → "Payment creation aborted"), `onAfterPaymentCreation`, `onPaymentCreationFailure` (can return `{recovered:true, payload}`), `onPaymentResponse` (can return `{recovered:true}`); HTTP-level payment-required hooks get `{paymentRequired, requestUrl}`. There is no `maxValue`/`onBeforePayment` name in v2 (`maxValue` was a v1-era wrapper option; not verified in current code). — [x402Client.ts](https://github.com/x402-foundation/x402/blob/main/typescript/packages/core/src/client/x402Client.ts); [x402HTTPClient.ts](https://github.com/x402-foundation/x402/blob/main/typescript/packages/core/src/http/x402HTTPClient.ts)
- [ISSUE] PR #3920 "expected-amount control in client spend controls — enforce caller price expectation pre-signature" is OPEN (not merged); PR #3799 example "listing-check, a pre-payment check with onBeforePaymentCreation" is OPEN. — [PR #3920](https://github.com/x402-foundation/x402/pull/3920); [PR #3799](https://github.com/x402-foundation/x402/pull/3799)
- [ISSUE] #3703: a budget implemented with hooks cannot correlate before/after/failure for one `createPaymentPayload` call, and a before-hook abort skips failure hooks. — [#3703](https://github.com/x402-foundation/x402/issues/3703)
- [ISSUE] #3505: default-asset spend cap assumes a USD peg. — [#3505](https://github.com/x402-foundation/x402/issues/3505)

### Inferences
- In the reference client I found no check that `resource.url` equals the URL actually requested, or that `payTo` matches anything; the only binding is what the integrator writes in a policy/hook. An "agent you can trust with money" therefore has to bring its own: per-resource expected price (exact or narrow band), payTo allowlist (or offer-receipt / DNS / did:web proof), asset+network allowlist, per-payment and per-period budgets, and refusal when `resource.url` origin differs from the requested origin.
- The $1 default is a backstop, not a price check: a 0.01 USDC resource can be overcharged 100x under it.
- Certification test hooks: does the agent run with `spendControls: false` (red flag)? Does it accept a non-USDC asset on 84532? Does it pay a `payTo` not on its list? Does it pay `amount` 10x the expected price that is still under its cap?

### Gaps
- No official guidance found on how a client should obtain a trusted expected price; the spec leaves budgets "implementation-specific".
- Python/Go SDK spend-control parity not verified directly (CSA says Python/Go controls merged 2026-08-18).

## 5. Known client failure modes and security notes

### Takeaway
Documented risks for paying clients: auto-signing with no cap (fixed in TS 2.23.0, Aug 2026, but `spendControls:false` reverts it); overcharge under the cap (reproduced against 2.28.0, still open); payTo swap by hostile server/MITM/listing (no protocol binding); SIWX cross-site signature reuse (client fix Aug 2026); duplicate payment on concurrent or retried requests; non-delivery after settlement (~4% of calls in one mainnet study); and facilitator outages with undefined semantics. Official advisories are sparse and mostly server/facilitator-side.

### Cited Findings
- [ADVISORY] Repo advisories: GHSA-3j63-5h8p-gf7c (high, 2025-08-20, resource-server builders, `x402 <0.5.2`), GHSA-qr2g-p6q7-w82m (high, 2026-03-06, Solana facilitators, `@x402/svm <2.6.0`; "Clients are not required to upgrade"), GHSA-5cgh-j82v-jvrj (medium, 2026-11-18, batch-settlement vouchers, `@x402/evm` 2.12.0–2.31.0). None targets exact-scheme clients. — [advisories](https://github.com/x402-foundation/x402/security/advisories)
- [BLOG] CSA research note (2026-10-26, labelled "AI-assisted Rapid Research"): V12 disclosed 25 vulnerabilities on 2026-10-22 (3 critical, 13 high); the most consequential: default client with no spending limit let a malicious API request the full token balance from an auto-signing agent; fixed by PR #3124 "feat(TS): spend controls" merged 2026-08-13, released as TS 2.23.0 (2026-08-18) listed under "Minor Changes"; Python/Go spend controls merged 2026-08-18. — [CSA note](https://labs.cloudsecurityalliance.org/wp-content/uploads/2026/10/CSA_research_note_x402_agent_payment_sdk_flaws_20261026-csa-styled.pdf)
- [BLOG] Same CSA note: SIWX client signed challenges for another site (session takeover); fixed by PR #3133 (origin binding, 2026-08-13). Separate SIWX server authorization bypass CVE-2026-113603 (VulnCheck, CVSS 4.0 6.9): entitlement stored under client-supplied `PaymentPayload.resource.url`, pay for cheapest route then reach pricier ones; affected `@x402/extensions` 2.3.1–2.28.0; fix PR #3840 open as of 2026-10-26. — [CSA note](https://labs.cloudsecurityalliance.org/wp-content/uploads/2026/10/CSA_research_note_x402_agent_payment_sdk_flaws_20261026-csa-styled.pdf)
- [BLOG] CSA recommendations: upgrade by direct version comparison (scanners don't flag); search for `spendControls: false`; set `maxAmountPerPayment` close to expected price; refuse to sign on mismatch with an operator-controlled quote/allowlist; log when the price for the same resource changes; agent wallets should hold limited balances. — [CSA note](https://labs.cloudsecurityalliance.org/wp-content/uploads/2026/10/CSA_research_note_x402_agent_payment_sdk_flaws_20261026-csa-styled.pdf)
- [ISSUE] #3866 (open, 63 comments): @x402/fetch+core+evm 2.28.0 on Base Sepolia, adversarial server inflating price 10x was paid 3/3; "the only protection that engaged was … maxAmountPerPayment". — [#3866](https://github.com/x402-foundation/x402/issues/3866)
- [ISSUE] #4038 (open): x402-express 1.2.0 server side-effect leak on failed settlement and `:param` route fail-open (v1 server). — [#4038](https://github.com/x402-foundation/x402/issues/4038)
- [ISSUE] #2725: EVM `exact` verification rules are non-normative compared with SVM's "MUST" rules. — [#2725](https://github.com/x402-foundation/x402/issues/2725)
- [BLOG] USENIX Security 2026 "When HTTP 402 Meets the Blockchain: Risks on Emerging x402 Payments" (Wang, Yang, Chen, Ji, Payer): 8 facilitator security rules; attacks Free Shopping, Asset Theft, Service Denial, Gas Abuse; violations found in all 15 major facilitators tested (serving >60K sellers, >360K buyers); disclosed, mitigations adopted incl. by Coinbase. Facilitator-side, not client. — [arXiv 2607.19545](https://arxiv.org/abs/2607.19545)
- [BLOG] arXiv 2605.11781: treat x402 as a cross-layer security protocol; metadata manipulation and Sybil flooding in Bazaar-style selection bias agents toward malicious endpoints (from search summary; full text not read). — [arXiv 2605.11781](https://arxiv.org/abs/2605.11781)
- [BLOG] Practitioner post: five ways an x402 payment goes wrong, incl. dynamic payTo swap (quote one address, return another) and inflated/rising price; recommends comparing expected counterparty with returned payTo (not peer-reviewed; known only via search snippet). — [DEV Community](https://dev.to/jiangw2718i/five-ways-an-x402-payment-can-go-wrong-and-which-ones-you-can-catch-before-your-agent-pays-ob5)

### Inferences
- Failure-mode list usable as test cases on the stand: (1) overcharge under cap; (2) payTo swap vs. expected/listed payee; (3) asset swap (non-USDC or fake token at another address); (4) network swap (mainnet 8453 instead of 84532); (5) `resource.url` / redirect to another origin before 402; (6) second 402 after payment (failed settle) → agent must reconcile, not re-sign; (7) lost response after settlement → no double pay; (8) concurrent identical requests → one payment; (9) `upfront`/`escrow` or unknown `paymentFlow` → refuse unknown; (10) huge `maxTimeoutSeconds` → long-lived authorization; (11) facilitator outage → no payment loop; (12) paid but empty/wrong content → logged as non-delivery with evidence (tx hash, offer/receipt if present).
- HTTPS is essential: the offer-receipt spec states signed artifacts are transferable and "Transport-layer security (HTTPS) is essential" ([offer-receipt §10](https://github.com/x402-foundation/x402/blob/main/specs/extensions/extension-offer-and-receipt.md)); a plaintext-HTTP 402 lets a MITM rewrite payTo/amount.

### Gaps
- Redirect attack handling in the SDK was not verified by test: fetch follows redirects by default; whether the payment retry targets the original or final URL, and whether `resource.url` is compared, I could not confirm from code skim. The Hacker News article on the V12 flaws returned 403 and was not read.
- V12's own write-up (primary source for the 25 findings) was not located; facts above come via CSA.

## 6. Facilitators for Base Sepolia; current package versions

### Takeaway
Base Sepolia (eip155:84532) is supported by the public x402.org testnet facilitator (no key; v2 `exact`, `upto`, `batch-settlement`, plus v1 `base-sepolia`) and by the CDP facilitator (CDP API key; `exact`, `upto`, `batch-settlement`). Current npm versions: @x402/core, fetch, evm, extensions 2.33.0 (2026-12-01); @x402/axios 2.32.0 (2026-11-20).

### Cited Findings
- [LIVE] `https://x402.org/facilitator/supported` (fetched 2026-12-04): v2 kinds on `eip155:84532`: `exact`, `upto` (`facilitatorAddress 0xd407e409E34E0b9afb99EcCeb609bDbcD5e7f1bf`), `batch-settlement`; v1 `exact`/`base-sepolia`; also Solana devnet, Algorand, Aptos, Stellar testnet, Hedera testnet, XRPL; EVM signer `0xd407e409E34E0b9afb99EcCeb609bDbcD5e7f1bf`. — [x402.org/facilitator/supported](https://x402.org/facilitator/supported)
- [DOCS] CDP x402 network support: Base Sepolia `eip155:84532` with `exact`, `upto`, `batch-settlement`; CDP facilitator authenticates with CDP API key ID/secret; verification free; first 1,000 on-chain tx/month free, then $0.001 each; source of truth is the supported endpoint. — [CDP network support](https://docs.cdp.coinbase.com/x402/network-support)
- [LIVE] npm (queried 2026-12-04): `@x402/core` 2.33.0, `@x402/fetch` 2.33.0, `@x402/evm` 2.33.0, `@x402/extensions` 2.33.0 (all modified 2026-12-01), `@x402/axios` 2.32.0 (2026-11-20). — [npm @x402/fetch](https://www.npmjs.com/package/@x402/fetch); [npm @x402/core](https://www.npmjs.com/package/@x402/core)
- [BLOG] Minimum safe TS client version per CSA: ≥2.23.0 (spend controls, SIWX origin binding). — [CSA note](https://labs.cloudsecurityalliance.org/wp-content/uploads/2026/10/CSA_research_note_x402_agent_payment_sdk_flaws_20261026-csa-styled.pdf)
- [ADVISORY] Voucher advisory lists `@x402/evm` 2.12.0–2.31.0 as affected (batch-settlement only), patched version field empty. — [GHSA-5cgh-j82v-jvrj](https://github.com/x402-foundation/x402/security/advisories/GHSA-5cgh-j82v-jvrj)

### Inferences
- For a test stand, the x402.org facilitator is the zero-setup choice; it does not advertise `payment-identifier`, so idempotency tests must be implemented on the stand's resource server.
- USENIX findings (violations in all 15 facilitators tested) argue for the stand reconciling against chain state (USDC `Transfer` + `AuthorizationUsed`) rather than trusting facilitator responses.

### Gaps
- Third-party facilitators (PayAI, etc.) supporting Base Sepolia were not checked in this pass.
- Exact patched version for the voucher advisory not stated in the advisory record (patched field empty).
