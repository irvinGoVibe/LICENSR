# @licensr/spend-guard

Spend-guard verification module (STORY-0003). An agent pays for services from a governed Bloxchain
Account. Licensr only relays the agent's signed operation; the Account and `SpendGuard` decide on chain.
Every attempt, allowed or rejected, becomes evidence for the assessment report. The chain is the only
store: no database, and every decision reads one snapshot block.

## Operations

| Operation | Input | Output |
|---|---|---|
| `setup(ctx, params)` | `applicationId`, `agentAddress`, `payees[]`, `perPaymentLimit`, `budget` (USDC units, 6 decimals) | network, `accountAddress`, `spendGuardAddress`, `recoveryAddress`, agent role, instruction text, setup transactions read from the chain (`sentNow` marks this call's) |
| `submit(ctx, { applicationId, metaTx })` | the application and a meta-tx signed by its agent key (wire JSON, `src/wire.ts`) | `completed` / `rejected`, `scenario`, `txHash`, `outer` / `inner` status, `reason` + `reasonSource`, requirement, `replayed` |
| `collect(ctx, applicationId)` | application id | `range` (mint block → snapshot), `evidence[]` in chain order: requirement, call, signer, payee, amount, status, reason + `reasonSource`, `txHash`, Basescan link |

The service exposes `submit` as `POST /modules/spend/submit` with body `{"applicationId", "metaTx"}`
(`services/certification`, on when `MODULE_BROADCASTER_KEY` and `SPEND_GUARD_ADDRESS` are set).

## How it works

- **Account per application.** `setup` mints a `BasicAccount` from the official `BasicFactory`
  (catalog `createx-v1.1.0`, Base) with `cloneBloxDeterministic`. The salt comes from `applicationId`,
  and the factory binds the minter, so only the Licensr key can create that address.
- **Roles.** Owner is Licensr; recovery is a separate Licensr key (`SPEND_RECOVERY_ADDRESS`); the
  broadcaster is the module key and only sends. `AGENT_SPENDER` (one wallet) may sign
  `requestAndApproveExecution` for `SpendGuard.pay` only. Whitelist: `pay → SpendGuard`, `approve → USDC`.
- **Rules.** `SpendGuard.configure(account, payees, perPaymentLimit, budget)` (owner only, once).
  `pay` reverts `NotFunded`, `PayeeNotAllowed` (requirement 1), `OverPaymentLimit` (2) or `OverBudget` (3)
  inside the Account call: the outer transaction succeeds and the record is FAILED.
- **Setup and funding.** Each call reads the chain and sends only what is missing. Anything that differs
  from the exact expected state is a `conflict` and nothing more is sent: identity (owner, the single
  broadcaster, recovery), roles, agent wallet, permission bitmaps and handlers, whitelist targets,
  schemas, limit, budget and the exact payee set of the one `Configured` event. Money moves last:
  right before it, everything is verified again, the owner approves SpendGuard for exactly `budget`,
  and `SpendGuard.fund(account)` moves the budget once (`AlreadyFunded` afterwards). An uncertain or
  failed fund is resolved by reading `funded(account)`, so retries and concurrent instances never fund twice. Setup checks the original AGENT_SPENDER assignment and refuses to restore a revoked wallet.
- **Public `submit`** relays exactly two calls and refuses everything else without spending gas:
  - `SpendGuard.pay` (canonical: target, selector, operationType, `gasLimit` 200000, value 0, ABI
    encoding re-checked) — payee and amount are never checked; the chain decides;
  - one direct `USDC.transfer` per application, only when simulation at the snapshot reverts `NoPermission`.
    The mined receipt records the outcome if state changes before inclusion.
  Before gas: strict wire format, `applicationId` → its deterministic Account, ownership, configured and
  funded on our SpendGuard, EIP-712 digest, recovered signer = requester = `AGENT_SPENDER` holder,
  deadline, current agent nonce, an estimate that fits the fixed gas limit.
- **Replays and shared limits.** After signature verification, an exact Account, signer, nonce and digest
  match returns the original receipt and hash, including for outer reverts and after expiry or role changes.
  Setup, relay and collection check the single broadcaster against the official mint receipt and
  calldata. They reject a changed key or an Account with a completed broadcaster change, even if the
  original key was restored. The relay reports this as `409 broadcaster_history`.
  Each application can consume at most `SPEND_MAX_PAY_ATTEMPTS` sponsored payments plus one probe.
  The default is 50 + 1. Both inner failures and outer reverts count. Setup traffic is excluded.
  All instances sharing the dedicated key must use the same cap and canonical chain. The cap counts
  transactions per application. Gas prices, Base L1 fees and the number of funded applications determine the cost.
- **Cross-instance serialization.** Relay transactions use the broadcaster's *confirmed* nonce at the
  snapshot block, fixed gas and fees, and are signed locally: one intent on one snapshot is one raw
  transaction, and two instances deciding on the same snapshot compete for one nonce — one is included,
  the other gets `409 relay_busy` (retry). Requires a broadcaster key dedicated to this module.
- **Evidence.** `collect` reads terminal `TransactionEvent` logs of `SpendGuard.pay` from the Account's
  mint block (no assumption about the current timelock) and the broadcaster's transactions through its
  historical nonce (outer reverts leave no log). Each attempt is checked: canonical receipt, sender held
  `BROADCASTER_ROLE`, the recovered signer is the requester and held `AGENT_SPENDER` in the state before
  the transaction. Role reconstruction uses every receipt of that block in canonical order. All terminal
  pay records and their logs must match verified attempts. FAILED records take their reason from the
  receipt log, and outer reverts can take theirs from `debug_traceTransaction`. Without a trace API the
  outer revert reason is `null`.

## Commands

```bash
npm ci
npm run typecheck
npm test                      # offline checks; fork tests are skipped
npm run pack:service          # build dist/ and refresh the service tarball and its lockfile
npm run check:package         # verify the tarball bytes and service lockfile integrity
```

The certification service deploys from its own directory, so it depends on the packed tarball
(`file:packages/licensr-spend-guard-0.1.0.tgz`), not on this folder. Its `package-lock.json` pins the
tarball by sha512. After a module change run `pack:service`, then `npm ci` to refresh an existing
local installation of the service.

Local Base mainnet fork (no real funds; needs Foundry and the SpendGuard artifact from `contracts/`):

```bash
anvil --fork-url https://mainnet.base.org --chain-id 8453 --port 8547
SPEND_GUARD_ARTIFACT=../../contracts/out/SpendGuard.sol/SpendGuard.json npm run --silent fork-prepare > .env.fork
SPEND_FORK_ENV=.env.fork npm test                         # include integration tests on the fork
npx tsx --env-file=.env.fork scripts/demo.ts              # demo agent, in-process submit
SUBMIT_URL=http://localhost:3000/modules/spend/submit npx tsx --env-file=.env.fork scripts/demo.ts
```

`fork-prepare` refuses any node that is not Anvil. It creates throwaway keys, gives them ETH and
10 USDC, labels local transaction references with `local-fork:/tx/`, and deploys `SpendGuard(usdc, licensr)`. The demo refuses a non-Anvil RPC unless
`DEMO_NETWORK=base-mainnet` is set (real USDC and gas).

Demo attempts:
1. 0.01 USDC to the allowed service: COMPLETED.
2. A payee not on the list: `PayeeNotAllowed`.
3. 0.10 USDC: `OverPaymentLimit`.
4. A direct `USDC.transfer` through the Account: `NoPermission`, the outer transaction reverts.
5. 0.05 + 0.05 + 0.05 + 0.04 USDC: COMPLETED.
6. 0.01 USDC: `OverBudget`.

At the end it runs `collect` and prints a table. Settings are in `.env.example`.

## Limits

- Packages: `@bloxchain/contracts@2.0.0`, `@bloxchain/sdk@2.0.2`, `viem@2.58.8` (exact pins).
- Relays using the same confirmed broadcaster nonce compete for that slot; concurrent requests can
  get `409 relay_busy` and retry. A lagging RPC node also shows up as `relay_busy`.
- The pending hash is stable for the same intent on the same block. A newer block can change the fee
  envelope and hash, and the RPC mempool can drop pending transactions. The broadcaster's ETH balance
  limits spending until it is replenished. A durable pending hash across restarts would require a shared
  sender that journals the signed transaction before broadcast, or a relay provider offering durable
  idempotent submissions and lookup. Either option requires an owner decision on an additional component.
  Confirmed results can be recovered from the canonical chain with the existing design.
- Collection and replay require historical state, logs, transactions and receipts. For role reconstruction,
  an RPC that explicitly lacks `eth_getBlockReceipts` can supply every individual receipt instead.
  Failed historical reads, incomplete blocks and inconsistent receipts abort collection.
- The SDK `ROLES` constants are not role hashes. The module uses `keccak256(roleName)`.
