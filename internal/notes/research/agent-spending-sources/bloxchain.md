---
schema_version: 2
id: "NOTE-0015"
project: "licensr"
kind: "note"
title: "Bloxchain Protocol (Particle CS): certificate-gated USDC spending by an AI agent on a governed Account (Base Sepolia)"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: null
sources: []
approved_by: null
approval_ref: null
source_system: "file"
source_id: "agent-spending-source-bloxchain"
source_url: null
source_revision: null
occurred_at: "2026-12-04"
feature_ids: []
---

# Bloxchain Protocol (Particle CS): certificate-gated USDC spending by an AI agent on a governed Account (Base Sepolia)

> Исходная заметка исследователя (AI-агент) от 04.12.2026, на английском. Сводка и вывод на русском: [исследование](../agent-spending-assessment-research.md). Сверено вручную только то, что перечислено в сводке.

Research date: 2026-12-04. Primary source is the repository itself, shallow-cloned at commit `a7fd898759a3c3e39256caada302718494696967` (Fri Dec 4 2026). Repo root: https://github.com/PracticalParticle/Bloxchain-Protocol (below abbreviated `REPO/`; file links point at `main`). Contract quotes come from reading the source, not from docs, unless marked otherwise.

Short links used below:
- README: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md
- Addresses: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json
- EngineBlox: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol
- GuardController: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/execution/GuardController.sol
- GuardControllerDefinitions: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/execution/lib/definitions/GuardControllerDefinitions.sol
- BaseStateMachine: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/base/BaseStateMachine.sol
- BasicAccount: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/account/BasicAccount.sol
- Getting started: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md
- Five things the revert will teach you: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md
- Guard controller guide: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/guard-controller.md
- Repo changelog: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/CHANGELOG.md
- SDK changelog: https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/sdk/typescript/CHANGELOG.md
- Agent guide (hosted docs): https://docs.bloxchain.app/guides/agent-assisted-requests
- Prize text: ETHGlobal page https://ethglobal.com/events/agenticmarkets/prizes returns HTTP 403 to automated fetch; text quoted from a verbatim capture made in the owner's Chrome on 2026-12-03, stored locally at `hackathons/ethglobal-agentic-markets-2026-12/prize-tracks/_sources/ethglobal-prizes-2026-12-03.md`.

## Q1. Core concepts: Account types, roles, permissions/whitelists, time-lock, meta-transactions, events, status codes

### Takeaway
The only official account is `BasicAccount` (minted by `BasicFactory`), composed of SecureOwnable + RuntimeRBAC + GuardController on top of the EngineBlox state machine. Every governed call is a `TxRecord` with status `PENDING → EXECUTING → COMPLETED/FAILED` (or `CANCELLED`), gated by three independent things: a registered function schema, a target whitelist per selector, and a role grant of specific `TxAction`s. Time-lock is 1 to 90 days on the direct path; the meta-transaction approve path deliberately skips it.

### Cited Findings

Account types and composition
- Composition is "EngineBlox → BaseStateMachine → optional SecureOwnable / RuntimeRBAC / GuardController → Account". `BasicFactory` mints `BasicAccount`; teaching samples under `contracts/examples/` are "learning evidence only — not for live value". — [README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md)
- `BasicAccount` is "Canonical account on the Account pattern (GuardController + RuntimeRBAC + SecureOwnable)". Constants `MIN_TIME_LOCK_PERIOD = 1 days`, `MAX_TIME_LOCK_PERIOD = 90 days`; out-of-range reverts `InvalidTimeLockPeriod`. Its constructor calls `_disableInitializers()`, so it is only a clone source. — [BasicAccount.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/account/BasicAccount.sol)
- `BasicAccount` disables attached payments: `_requestTransactionWithPayment` reverts `NotSupported`, `_requestAndApproveTransaction` requires empty `PaymentDetails`, and `_addTargetToWhitelist` rejects `ATTACHED_PAYMENT_RECIPIENT_SELECTOR`. So `executeWithPayment` cannot be used on the official account. — [BasicAccount.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/account/BasicAccount.sol)
- `BasicAccount` is "Outside the Nethermind core audit scope; see `contracts/core/AUDIT.md`" (the audit covers `contracts/core/` only). — [BasicAccount.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/account/BasicAccount.sol); [examples README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/examples/README.md)
- Other templates (`TestAccount` with a 1-second time-lock floor, `CopyBlox`, `SimpleVault`, `PayBlox`, `SimpleRWA20`, `GuardianSafe`) have no official deployment, are not shipped in `@bloxchain/contracts`, and "must not be deployed or used to hold value on live networks". — [examples README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/examples/README.md)
- There is no separate BasicAccount client in the SDK: "Point `SecureOwnable`, `RuntimeRBAC`, and `GuardController` at it." — [README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md)

Roles
- Three protected system roles: `OWNER_ROLE`, `BROADCASTER_ROLE`, `RECOVERY_ROLE`. RuntimeRBAC refuses `ADD_WALLET`/`REVOKE_WALLET` on protected roles (`CannotModifyProtected(roleHash)`); "any 'manager', 'operator' or 'desk' persona you need is a **runtime** role you create — `CREATE_ROLE`, `ADD_WALLET`, then `ADD_FUNCTION_TO_ROLE`", in that order in one batch. — [Five things](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md)
- `RoleConfigActionType` = `CREATE_ROLE, REMOVE_ROLE, ADD_WALLET, REVOKE_WALLET, ADD_FUNCTION_TO_ROLE, REMOVE_FUNCTION_FROM_ROLE`; applied via `roleConfigBatchRequestAndApprove` → `executeRoleConfigBatch`. — [IRuntimeRBAC.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/access/interface/IRuntimeRBAC.sol); [RuntimeRBAC.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/access/RuntimeRBAC.sol)
- Default grants: "OWNER_ROLE: Can sign/request time-delay and meta-transaction operations (8 permissions)"; "BROADCASTER_ROLE: Can execute meta-transaction operations (5 permissions)". — [GuardControllerDefinitions.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/execution/lib/definitions/GuardControllerDefinitions.sol)
- Ownership/broadcaster/recovery changes go through SecureOwnable workflows: `transferOwnershipRequest`, `transferOwnershipDelayedApproval`, `transferOwnershipApprovalWithMetaTx`, `transferOwnershipCancellation`, `updateBroadcasterRequest`, `updateRecoveryRequestAndApprove`, `updateTimeLockRequestAndApprove`, etc. — [SecureOwnable.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/security/SecureOwnable.sol)
- Hosted-docs advice for agents: create a custom role (e.g. `TREASURY_REQUESTER`), grant it "the **Request** step only, on the one action the agent needs"; "The agent should never hold **Owner**, **Broadcaster**, or **Recovery**." — [Agent guide](https://docs.bloxchain.app/guides/agent-assisted-requests)

Permissions: actions, schemas, whitelists
- `TxAction` enum (exact): `EXECUTE_TIME_DELAY_REQUEST, EXECUTE_TIME_DELAY_APPROVE, EXECUTE_TIME_DELAY_CANCEL, SIGN_META_REQUEST_AND_APPROVE, SIGN_META_APPROVE, SIGN_META_CANCEL, EXECUTE_META_REQUEST_AND_APPROVE, EXECUTE_META_APPROVE, EXECUTE_META_CANCEL`. Grants are a `grantedActionsBitmap` over this enum. — [EngineBlox.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol)
- "A whitelist is not a permission": schema (`GuardConfigActionType.REGISTER_FUNCTION`), target whitelist (`ADD_TARGET_TO_WHITELIST`) and role grant (`RoleConfigActionType.ADD_FUNCTION_TO_ROLE`) are "three separate things, configured by two different batches, and a governed call needs all three". Missing grant → `NoPermission(caller)`; missing whitelist → `TargetNotWhitelisted`. — [Five things](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md); [Getting started §7](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md)
- `GuardConfigActionType` = `ADD_TARGET_TO_WHITELIST, REMOVE_TARGET_FROM_WHITELIST, REGISTER_FUNCTION, UNREGISTER_FUNCTION`, applied via `guardConfigBatchRequestAndApprove` / `executeGuardConfigBatch`. `REGISTER_FUNCTION` data = `abi.encode(string functionSignature, string operationName, TxAction[] supportedActions)`. — [IGuardController.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/execution/interface/IGuardController.sol); [GuardController.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/execution/GuardController.sol)
- `_registerGuardedFunction` registers runtime selectors with `enforceHandlerRelations: true`, `isProtected: false`, `isGrantRevocable: true`, `handlerForSelectors: [self]`. Grants on such a selector must self-reference, else `HandlerForSelectorMismatch`. — [GuardController.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/execution/GuardController.sol); [Five things §2](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md)
- Permission check `_validateExecutionAndHandlerPermissions` requires the wallet to hold the action on **both** the execution selector (e.g. your `pay(...)`) and the handler selector (e.g. `executeWithTimeLock`'s selector). The built-in handler schemas (`executeWithTimeLock`, `approveTimeLockExecution`, `requestAndApproveExecution`, meta approve/cancel) are registered with `enforceHandlerRelations: false`. — [EngineBlox.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol); [GuardControllerDefinitions.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/execution/lib/definitions/GuardControllerDefinitions.sol)
- Changing a grant is REMOVE + ADD in one batch (`ResourceAlreadyExists` otherwise). Built-in schemas are mostly `isGrantRevocable: false` (`GrantNotRevocable`); runtime-registered selectors are revocable. — [Five things §3–4](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md)
- One role may not hold both a `SIGN_META_*` and an `EXECUTE_META_*` action on the same selector: `ConflictingMetaTxPermissions(<selector>)`. Signer and broadcaster must be different roles. — [Five things](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md)
- ERC-20 `transfer(address,uint256)` (`ERC20_TRANSFER_SELECTOR`) is registered at init with all nine actions supported, but no role holds it; whitelist is on the **token contract**, not the recipient. Native transfers (`NATIVE_TRANSFER_SELECTOR`) have open destinations since protocol 1.1.0. — [README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md); [Getting started §7](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md); [CHANGELOG](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/CHANGELOG.md)
- Read functions `getFunctionSchema`, `getFunctionWhitelistTargets`, `getActiveRolePermissions` are gated by `_validateAnyRole()`; a reader without a role gets `NoPermission(0x0)`. SDK `flowReadiness` / `formatFlowReadiness` checks schema + whitelist + grants in one call and fails closed. — [Five things](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md)

Time-lock execution (GuardController, exact signatures)
- `executeWithTimeLock(address target, uint256 value, bytes4 functionSelector, bytes params, uint256 gasLimit, bytes32 operationType) returns (uint256 txId)` — creates a PENDING record; checks permission `EXECUTE_TIME_DELAY_REQUEST` and whitelist. `releaseTime = block.timestamp + timeLockPeriodSec`. — [GuardController.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/execution/GuardController.sol); [EngineBlox.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol)
- `approveTimeLockExecution(uint256 txId)` — needs `EXECUTE_TIME_DELAY_APPROVE`; enforces release time, reverts `BeforeReleaseTime(releaseTime, currentTime)` early. — [GuardController guide](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/guard-controller.md)
- `cancelTimeLockExecution(uint256 txId)` — needs `EXECUTE_TIME_DELAY_CANCEL`. — [GuardController.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/execution/GuardController.sol)
- `approveTimeLockExecutionWithMetaTx(MetaTransaction metaTx)` / `cancelTimeLockExecutionWithMetaTx(MetaTransaction metaTx)` — signer holds `SIGN_META_APPROVE`/`SIGN_META_CANCEL`, submitter holds `EXECUTE_META_APPROVE`/`EXECUTE_META_CANCEL`. "The releaseTime (timelock) is intentionally NOT enforced on this path." — [EngineBlox.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol); [Five things, "Meta-approve is not the timelock"](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md)
- `requestAndApproveExecution(MetaTransaction metaTx)` — one signature requests and executes immediately; signer `SIGN_META_REQUEST_AND_APPROVE`, broadcaster `EXECUTE_META_REQUEST_AND_APPROVE`. README: "Signed paths skip the time lock... Give an automated signer (agent or bot) a narrow role and a tight allowlist, or keep it on the time-locked path so a person can cancel." — [README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md)
- `executeWithPayment(...)` exists in GuardController but reverts on BasicAccount (see above). — [BasicAccount.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/account/BasicAccount.sol)

Meta-transactions
- EIP-712 typed data: `TxParams(address requester,address target,uint256 value,uint256 gasLimit,bytes32 operationType,bytes4 executionSelector,bytes executionParams)` and `MetaTxParams(uint256 chainId,uint256 nonce,address handlerContract,bytes4 handlerSelector,uint8 action,uint256 deadline,uint256 maxGasPrice,address signer)`. — [EngineBlox.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol)
- Helpers on the account: `createMetaTxParams`, `generateUnsignedMetaTransactionForNew`, `generateUnsignedMetaTransactionForExisting`, `getSignerNonce`. SDK signs with `MetaTransactionSigner.signMetaTransactionWithWallet` ("signs the contract's EIP-712 digest, never EIP-191"). Deadline passed to `createMetaTxParams` is a duration in seconds. — [BaseStateMachine.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/base/BaseStateMachine.sol); [Getting started §3](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md)
- Protocol 1.1.0: request-and-approve signs `txRecord.txId = 0` (non-zero reverts `TransactionIdMismatch(0, txId)`); approve/cancel include the real `txId`. "Two different signers who sign the same intent each produce an execution; de-duplicate at the app layer." — [CHANGELOG](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/CHANGELOG.md)
- Hosted app flow for agents: agent signs off-chain, saves `.bloxmeta.json`, human imports it under **Approvals → Import signed file**, reviews, **Add to Approved**, then **Execute** with a broadcaster-capable wallet. "A signed file is a bearer instrument." — [Agent guide](https://docs.bloxchain.app/guides/agent-assisted-requests)

Events and status codes
- `enum TxStatus { UNDEFINED, PENDING, EXECUTING, PROCESSING_PAYMENT, CANCELLED, COMPLETED, FAILED }` (numeric 0..6). — [EngineBlox.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol)
- `event TransactionEvent(uint256 indexed txId, bytes4 indexed functionHash, TxStatus status, address indexed requester, address target, bytes32 operationType, bytes32 resultHash)`; `event TxExecutionResult(uint256 indexed txId, bytes result)` emitted only on terminal COMPLETED/FAILED. Also `ComponentEvent(bytes4 indexed functionSelector, bytes data)` for config changes. — [EngineBlox.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol); [BaseStateMachine.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/base/BaseStateMachine.sol)
- Views for a review UI: `getPendingTransactions()`, `getTransaction(txId)`, `getTransactionHistory(fromTxId, toTxId)`. — [BaseStateMachine.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/base/BaseStateMachine.sol)

### Inferences
- For the "human expert" in the flow, the natural Bloxchain shape is a runtime role (e.g. `EXPERT_REVIEWER`) holding `SIGN_META_APPROVE` + `SIGN_META_CANCEL` on the payment selector (approves instantly via meta-tx, submitted by the broadcaster) or `EXECUTE_TIME_DELAY_APPROVE`/`CANCEL` (direct, but only after the 1-day minimum time-lock). Because of the 1-day floor on BasicAccount, a live demo of "approve" must use the meta-approve path; "cancel" works on either path at any time.

### Gaps
- Gas cost of individual governed calls (`requestAndApproveExecution`, `executeWithTimeLock`, config batches) is not documented anywhere I found; only the mint cost is published.

## Q2. Native thresholds / external policy checks vs custom guard; reading certificate status

### Takeaway
There is **no native amount threshold or external policy hook** usable on the official BasicAccount. The docs say explicitly that the guard checks only `(target, selector)`, never decodes calldata, and that spend ceilings are "separate work, not a guard configuration". A custom guard contract (our "LicenseGate") registered as a runtime selector and whitelisted as a target is required; it reads the certificate status itself.

### Cited Findings
- "The guard checks **`(target, selector)`**. That is the whole of it... It never decodes the calldata. **So a whitelist does not bound value.** `transfer(address,uint256)` whitelisted to a token means *any amount* of that token, to any recipient the call names." — [Five things, "What the guard does not see"](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md)
- "If you need amount- or destination-aware enforcement, that is separate work, not a guard configuration. On-account spend ceilings and destination allowlists... are tracked as their own protocol work and are not part of the guard today." and "Do not describe a whitelist to a user, an auditor or a regulator as a spend limit." — [Five things](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md)
- Hooks exist in the base (`_postActionHook` is an empty virtual; `_setHook`/`_clearHook` are internal "no access control... Extensions may expose an external setHook"), and `getHooks(selector)` is public. BasicAccount does not expose a setter. — [BaseStateMachine.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/base/BaseStateMachine.sol); [BasicAccount.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/account/BasicAccount.sol)
- Prize text: "Extending an Account contract is optional and not required to win." and requires "the current official deployment addresses". — prize capture (see header)
- Runtime selector registration: `REGISTER_FUNCTION` with `(functionSignature, operationName, supportedActions)`; then `ADD_TARGET_TO_WHITELIST` for that selector with the guard contract address; then role grants. — [GuardController guide](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/guard-controller.md); [GuardController.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/execution/GuardController.sol)
- When the target call reverts, the outer Bloxchain transaction does not revert: `executeTransaction` does a low-level `target.call{value, gas}(txData)`, and `_completeTransaction` sets `COMPLETED` on success, `FAILED` otherwise, writes `resultHash`, emits `TransactionEvent` and `TxExecutionResult`. — [EngineBlox.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol)

### Inferences (design proposal, not documented by Bloxchain)
Recommended design on the unmodified official BasicAccount:

1. Deploy our own `LicenseGate` contract on Base Sepolia. It holds no policy keys of its own; it trusts only `msg.sender == account`.
   - `payAuto(address to, uint256 amount)`: require `msg.sender == account`, require `registry.isValid(agentCertId)` (or a Merkle proof against a root the Accreditor/Issuer publishes), require `amount <= threshold`, then `USDC.transferFrom(account, to, amount)`.
   - `payReviewed(address to, uint256 amount)`: same certificate check, no threshold (or a higher hard cap), then `transferFrom`.
   - Alternative to `transferFrom`: the account sends USDC to LicenseGate in advance and LicenseGate pays out from its own balance. `transferFrom` keeps funds in the governed account; it needs a one-time governed `USDC.approve(LicenseGate, cap)` call (register/whitelist `approve(address,uint256)` on USDC, owner-signed). The allowance itself becomes a hard ceiling, which is a useful second guard.
2. Guard batch: `REGISTER_FUNCTION("payAuto(address,uint256)", "LICENSE_PAY_AUTO", [...])`, `REGISTER_FUNCTION("payReviewed(address,uint256)", "LICENSE_PAY_REVIEWED", [...])`, `ADD_TARGET_TO_WHITELIST` LicenseGate for both selectors.
3. Role batch:
   - `CREATE_ROLE AGENT`, `ADD_WALLET agent`, grant `SIGN_META_REQUEST_AND_APPROVE` on `payAuto` (and on handler `requestAndApproveExecution`); grant `EXECUTE_TIME_DELAY_REQUEST` on `payReviewed` (and on handler `executeWithTimeLock`). The agent never gets any approve action on `payReviewed`.
   - `CREATE_ROLE EXPERT`, `ADD_WALLET expert`, grant `SIGN_META_APPROVE` + `SIGN_META_CANCEL` on `payReviewed` (plus handler selectors for the meta approve/cancel functions).
   - `BROADCASTER_ROLE` grant `EXECUTE_META_REQUEST_AND_APPROVE` on `payAuto` and `EXECUTE_META_APPROVE`/`EXECUTE_META_CANCEL` on `payReviewed`.
   - This makes the threshold split structural: amounts above the threshold cannot go through `payAuto` (LicenseGate reverts) and `payReviewed` can only be requested by the agent, never executed without the expert.
4. Revocation: two complementary options.
   - Global (fits Licensr's registry model): Issuer/Accreditor marks the certificate revoked in the on-chain registry (or publishes a new Merkle root). LicenseGate's check then fails. Result on chain: outer tx succeeds, inner record `FAILED` (see Q4). Pending `payReviewed` items also fail at execution time even if the expert approves, because the check runs at execution, not at request.
   - Account-local (cleanest "rejected" for the demo): owner runs a role batch `REVOKE_WALLET AGENT agent` (or `REMOVE_FUNCTION_FROM_ROLE`, allowed because runtime selectors are revocable). Next request reverts outright with `NoPermission(agent)`. A small off-chain watcher or the Issuer acting as account owner could do this on revocation, but that is no longer "the registry alone".
   - For a fully on-chain "request itself reverts" based on the registry, the only route is a custom Account extension using hooks; that leaves the official catalog (the prize wants official addresses), so not recommended.
5. Reading the certificate: LicenseGate can call any view (e.g. `CertificateRegistry.status(certId)` or verify `MerkleProof.verify(proof, root, leaf)`). If a proof is needed, put it into the `payAuto` params; the guard never inspects params, so this works unchanged.

### Gaps
- No Bloxchain example of an external-policy guard contract; the design above is ours. No public issue tracking "spend ceilings" was found (repo issue list shows only PRs; `open_issues_count` = 0 on 2026-12-04 via GitHub API).
- Whether a runtime role can be granted the built-in handler selectors (e.g. `requestAndApproveExecution`) without hitting `GrantNotRevocable`/handler-list rules was not tested; the source suggests grant is allowed (handler schemas have `enforceHandlerRelations: false`), but verify with `flowReadiness` on testnet.

## Q3. Official addresses, networks (Base Sepolia?), package versions, deployment gas

### Takeaway
Base Sepolia (chain 84532) is officially supported with the shared CreateX catalog `createx-v1.1.0`; `BasicFactory` is `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`. Latest packages are `@bloxchain/contracts` 2.0.0 and `@bloxchain/sdk` 2.0.2 (both 2026-12-02). Minting one account costs about 16.2M gas and must be sent as a direct EOA call with gas limit 16,777,216 on Base Sepolia.

### Cited Findings
- `base-sepolia`: `chainId 84532`, `status: official`, `catalog: createx-v1.1.0`, explorer `https://sepolia.basescan.org`, mirrored 2026-12-02. No per-network gas overlay is declared for Base Sepolia, so the catalog default applies. — [Addresses](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json)
- Catalog `createx-v1.1.0` (same address on every listed network, "Engine VERSION 1.1.0"): EngineBlox `0x3500b5a7b73d691b32cec7bb7346dc16e78808a3`; SecureOwnableDefinitions `0x45daf8a1ad56f9d6095df38e562dddcdbc2652e7`; RuntimeRBACDefinitions `0xebf95ea80e5a5576f49b1458babbe5694e01c895`; GuardControllerDefinitions `0xc3978841885f8c6f7b408b7264c63842d66d0b2c`; BasicAccount (template, initializers disabled) `0xcd82b509a099b69e612ebc8c20bbe9f900b17402`; BasicFactory `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`. CreateX `0xba5ed099633d3b313e4d5f7bdc1305d3c28ba5ed`. — [Addresses](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json)
- Archived catalog `createx-v1` has different addresses (e.g. BasicFactory `0x6b6e4fb86ab52728d983d1a316ad9d8b48513215`); do not use it. — [Addresses](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json)
- Supported: 10 mainnets (Ethereum, Base, Optimism, Arbitrum One, Polygon PoS, BNB, Avalanche, Arc, Robinhood, Monad) and 6 testnets (Sepolia, Base Sepolia, Optimism Sepolia, Arbitrum Sepolia, Arc Testnet, Robinhood Testnet). — [README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md)
- npm: `@bloxchain/contracts` latest `2.0.0` (published 2026-12-02T15:26Z); `@bloxchain/sdk` latest `2.0.2` (2026-12-02T18:07Z); SDK versions 1.1.1, 1.2.0, 1.4.0, 2.0.1, 2.0.2. — `npm view` run 2026-12-04; [npm sdk](https://www.npmjs.com/package/@bloxchain/sdk); [npm contracts](https://www.npmjs.com/package/@bloxchain/contracts)
- "Install the current major (**2**) of both packages... Major 2 matches today's official deployments (catalog `createx-v1.1.0`); an older major does not." Install: `npm install @bloxchain/sdk @bloxchain/contracts viem`. Node >=18.20.5 for package consumption. — [README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md)
- SDK 2.0.0 breaking renames: `isAccountBlox`/`inspectAccountBlox` → `isAccount`/`inspectAccount`; `accountBloxAbi` → `testAccountAbi`; `DEVELOPER_TOOL_CONTRACTS` removed. Older tutorials using the old names are stale. — [SDK changelog](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/sdk/typescript/CHANGELOG.md)
- SDK mint snippet: `resolveOfficialNetwork(official, chainId)`, `assertNetworkIsOfficial`, `getOfficialBasicMint(network)`, `new BasicFactory(publicClient, walletClient, factoryAddress, chain, basicFactorySendGasLimit(network))`, `factory.cloneBlox({ initialOwner, broadcaster, recovery, timeLockPeriodSec }, { from: ownerAddress })` (caller must equal `initialOwner`), `factory.cloneAddressFromReceipt(...)` (reads `BloxCloned` event). — [README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md)
- CLI: `npm run create-account` from a repo clone (key in gitignored `.env.deployment` as `DEPLOY_PRIVATE_KEY`); also the hosted app at bloxchain.app. — [README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md)
- Mint gas: catalog `BasicFactory.gas`: `cloneBloxObserved 16269478`, `sendWithGasLimit 16777216` (2^24), "Observed ~16.27M on Arbitrum Sepolia createx-v1.1.0". Getting started: ~16.14M used, needs ~16.67M limit; "the owner's **EOA calls `BasicFactory` directly**"; any contract in front (Safe, ERC-4337, forwarder, multicall) fails out-of-gas on EIP-7825-capped networks. Known limitation "M-1". — [Addresses](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json); [Getting started §5](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md)
- Network requirements: Cancun EVM (EIP-1153, MCOPY), per-tx gas limit ≥ ~16.7M. — [Getting started §6](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md)

### Inferences
- Cost in ETH on Base Sepolia is trivial (testnet), but the 16.7M gas limit means the mint must come from a plain EOA (not a Coinbase smart wallet / 4337 account). Use `basicFactorySendGasLimit(network)`; do not rely on `eth_estimateGas`.
- USDC on Base Sepolia is a standard ERC-20; the address must be taken from Circle's docs (not researched here).

### Gaps
- No measured Base Sepolia mint receipt is published (no `gas` overlay row for base-sepolia, so `cloneBloxObserved` there is unknown; assume ~16.2M like other L2s).

## Q4. How a rejection appears on-chain and how to show it in a demo

### Takeaway
There are two kinds of rejection. Policy rejections inside Bloxchain (no role grant, target not whitelisted, wrong status, early direct approve) **revert the whole transaction** with a named custom error. A rejection inside the target call (e.g. LicenseGate refusing a revoked certificate or an over-threshold amount) **does not revert**: the tx is mined successfully, and the record ends as `FAILED` (status 6) in `TransactionEvent`, with the revert data in `TxExecutionResult`.

### Cited Findings
- Bloxchain's own reference demo of "one allowed, one rejected": `governedTransfer(tokenAddress, recipient, 1n)` succeeds; `governedTransfer(otherToken, recipient, 1n)` "reverts TargetNotWhitelisted". "A signer with no grant is refused `NoPermission(signer)` the same way." — [Getting started §3](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md)
- "A mined outer receipt is not a result. `waitForTransactionAndAssertInner` throws when an inner record is `FAILED` (or when the outer receipt reverts)... To require success, call `readInnerOutcomes` on the receipt and check that at least one outcome is `COMPLETED`." For ERC-20, also check returndata or the `Transfer` event, since a token returning `false` can still yield COMPLETED. — [Getting started §3](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md)
- `_completeTransaction`: success → `COMPLETED`, else `FAILED`; then `removePendingTx`, `logTxEvent`, `emit TxExecutionResult(txId, executionResult)`. — [EngineBlox.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol)
- Early direct approval reverts `BeforeReleaseTime(releaseTime, currentTime)`. — [GuardController guide](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/guard-controller.md)
- Prize requirement: "a 2–4 minute demo video showing both an allowed and a rejected action enforced on-chain", plus public repo with "setup, architecture, and explorer/tx links", deploy "on any officially supported network with at least one governed Account", use "latest public @bloxchain/contracts and @bloxchain/sdk", and complete the Builder Feedback Form (https://forms.gle/DKkTisEkeEeh7nay7). Prize: $1,750 (1st $1,000 / 2nd $500 / 3rd $250). One listed direction is literally "Review-before-settle flows: Routine operations run under pre-approved rules while sensitive actions wait on hold to be reviewed, approved, or cancelled." — prize capture (see header)

### Inferences
- A **reverted** tx is the clearest visual on Basescan ("Fail" badge with the decoded custom error, if the contract is verified). But a reverted tx sent via a wallet is often blocked by pre-flight simulation; to get it on chain, send with an explicit gas limit and skip simulation, or show the simulated revert plus the mined `FAILED` record. Bloxchain's own sample relies on the revert surfacing in the client.
- A `FAILED` inner record shows as a **successful** tx on Basescan; to make it legible, show the Logs tab (`TransactionEvent` with `status = 6`, plus `TxExecutionResult` with LicenseGate's revert reason, e.g. `CertificateRevoked()`), and absence of a USDC `Transfer` log. Verify the LicenseGate contract on Basescan so the error decodes.
- Suggested demo sequence (4 tx links): (1) agent `payAuto` 5 USDC → COMPLETED, USDC Transfer log; (2) agent `payReviewed` 50 USDC → PENDING (visible via `getPendingTransactions()`); (3) expert `approveTimeLockExecutionWithMetaTx` → COMPLETED (or `cancelTimeLockExecutionWithMetaTx` → CANCELLED); (4) Issuer revokes certificate in registry, agent `payAuto` 5 USDC → FAILED record, no Transfer; optionally (5) owner revokes the agent wallet from the role → next request reverts `NoPermission(agent)`. Steps 4–5 together show both rejection shapes.

### Gaps
- Not verified whether Basescan decodes Bloxchain custom errors for an EIP-1167 clone (depends on proxy/implementation verification of the clone on Base Sepolia).

## Q5. Docs, examples, templates; known limitations and open issues

### Takeaway
Docs are thorough and candid about pitfalls; the best starting points are Getting started §3 and §7, "Five things the revert will teach you", and the hosted guides. Examples exist but are lab-only. Key limitations for our flow: no amount enforcement, 1-day minimum time-lock on BasicAccount, meta-approve bypasses the time-lock, mint needs a direct EOA at ~16.7M gas, BasicAccount outside the audit scope.

### Cited Findings
- Hosted docs: https://docs.bloxchain.app (developers: https://docs.bloxchain.app/developers); guides "Your first governed action from code" (https://docs.bloxchain.app/get-started/sdk-first-governed-action), "Team treasury", "Approve with an agent's help" (https://docs.bloxchain.app/guides/agent-assisted-requests), "Allowlisted contract calls" (https://docs.bloxchain.app/guides/contract-calls). — [README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md)
- Repo docs folder includes `getting-started.md`, `guard-controller.md`, `runtime-rbac.md`, `meta-transactions.md`, `secure-ownable.md`, `account-pattern.md`, `integrator-checklist.md`, `api-reference.md`, `five-things-the-revert-will-teach-you.md`, `WHITEPAPER.md`, `TECHNICAL_OVERVIEW.md`. — https://github.com/PracticalParticle/Bloxchain-Protocol/tree/main/docs
- Runnable from repo clone: `npm run provision:account -- --account 0x... --token 0x...` sets whitelist and the OWNER/BROADCASTER grant pair; not shipped in npm packages. — [Getting started §3](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md)
- Foundry example wiring tests exist: `test/foundry/examples/PayBloxWiring.t.sol`, `SimpleVaultWiring.t.sol`, `GuardianSafeWiring.t.sol`, `SimpleRWA20Wiring.t.sol`; integration `test/foundry/integration/WhitelistWorkflow.t.sol`, `MetaTransaction.t.sol`. — https://github.com/PracticalParticle/Bloxchain-Protocol/tree/main/test/foundry
- Audit: Nethermind report in `audits/nethermind/` covering `contracts/core/` only. — [README](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/README.md)
- Limitation: hosted agent tooling: "More AI tooling is described as in development" (import/broadcast flow works now). — [Agent guide](https://docs.bloxchain.app/guides/agent-assisted-requests)
- Limitation: "The same timelock collapse is reachable from the hook side, and is tracked as separate protocol work." — [Five things](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/five-things-the-revert-will-teach-you.md)
- Limitation: request-and-approve has "No review window"; "Whoever holds the signing grant can move funds immediately, bounded only by the whitelist and the broadcaster." — [Getting started §3](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/docs/getting-started.md)
- Limitation: `gasLimit == 0` in TxParams forwards all remaining gas; set a positive value for a bound. — [EngineBlox.sol](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/contracts/core/lib/EngineBlox.sol)
- Open issues: GitHub API on 2026-12-04 reports `has_issues: true`, `open_issues_count: 0`; recent items are merged PRs (e.g. #441 "docs: sdk golden path and agent caution in readme and getting-started", #416 "Open native-transfer destinations; refuse native whitelist ADD", #415 "basicaccount no attached payment"). Repo has 11 stars. — https://github.com/PracticalParticle/Bloxchain-Protocol/pulls?q=is%3Apr
- Prior hackathon project on Bloxchain: "AgentBlox" (ETHGlobal showcase) used Bloxchain as policy layer on a Sepolia treasury without modifying core contracts. — https://ethglobal.com/showcase/agentblox-1w1mc (search snippet only, page not opened)

### Inferences
- Packages and catalog moved fast (v1.1.0 catalog declared 2026-12-01/02, SDK major 2 on 2026-12-02). Expect docs/tutorials written before December to use old names or archived addresses; pin `@bloxchain/sdk@2.0.2` and `@bloxchain/contracts@2.0.0`.
- Because there is no event-forwarder or hook on BasicAccount, all certificate logic belongs in LicenseGate; Bloxchain contributes roles, the hold/approve/cancel state machine, the whitelist and the event trail.

### Gaps
- `docs.bloxchain.app/developers` and the SDK public walkthrough page were not opened directly; content was taken from repo docs, which the README says the hosted docs mirror.
- No information found on rate limits, per-period limits or counters (none appear in the source).
