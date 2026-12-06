# Issuer Workspace

Bun service for issuer applications, versioned methodologies from the x402 and Bloxchain templates, practice matrices and
package submission.

```sh
cd services/issuer-workspace
bun install --frozen-lockfile
ADMIN_ADDRESSES=0xYourAdminEoa bun run start
```

For local checks, also install the sibling dependencies used by the integration tests.

```sh
bun --cwd ../agent-check install --frozen-lockfile
npm ci --prefix ../certification
bunx tsc --noEmit && bun test
```

The service binds to `127.0.0.1:3001` by default. Set `HOST` and `PORT` to override.
`DATA_DIR` defaults to `data` and contains `issuer-workspace.sqlite`. Tests use `:memory:`.
`bun run start` runs [src/main.ts](src/main.ts), which composes wallet sign-in, OAuth, MCP and the workspace routes
([src/service.ts](src/service.ts)).

| Variable | Default | Meaning |
|---|---|---|
| `HOST` | `127.0.0.1` | Bind address. |
| `PORT` | `3001` | Bind port. |
| `DATA_DIR` | `data` | SQLite directory. Sessions, nonces, OAuth clients, codes and tokens live in the same database. |
| `PUBLIC_URL` | `http://HOST:PORT` | Public origin without a path. It is the sign-in domain and URI, the OAuth issuer, and `PUBLIC_URL/mcp` is the MCP resource. Must be HTTPS unless loopback. |
| `SITE_URL` | empty | Licensr site URL for links to published methodologies. With an empty value, the Studio API returns `publicUrl: null`. |
| `ADMIN_ADDRESSES` | empty | Comma-separated Licensr admin EOAs. Admins sign in with the same wallet flow. |
| `TRUST_PROXY` | off | `1` takes the client IP for rate limits from the last `X-Forwarded-For` entry. Enable only behind a proxy that sets it. |
| `DEV_AUTH` | off | `1` accepts the `x-issuer-address` header without a session and allows stub packages. Requires loopback `HOST` and `PUBLIC_URL`. Never set it on a public deployment. |
| `CERTIFICATION_API_URL` | empty | Base URL of the certification API (`services/certification`), for example `https://licensr-certification.vercel.app`. HTTPS unless loopback. Without it approval and issuance return 503. |
| `ADMIN_TOKEN` | empty | The certification API's own `ADMIN_TOKEN`. Sent only as `Authorization: Bearer` on `POST /accreditations`, never logged or returned. It grants nothing in the workspace. |
| `CERTIFICATION_TIMEOUT_MS` | `90000` | Timeout of one API call. The API answers after three confirmations of the EAS write. |
| `RPC_URL` | `https://mainnet.base.org` | Base mainnet RPC for read-only EAS calls: nonce, EIP-712 domain, accreditation and certificate records. |
| `EAS_ADDRESS`, `SCHEMA_UID_ACCREDITATION`, `SCHEMA_UID_MASTER`, `LICENSR_ADDRESS` | Base mainnet values from [eas-schemas.md](../../internal/wiki/architecture/contracts/eas-schemas.md) | Same names as in the certification API. Override only for another deployment. |

## API

JSON writes require `Content-Type: application/json`. Responses use UTF-8 JSON. Error responses have the shape
`{ error: { code, message } }`. Routes use opaque IDs and 1-based version numbers.
Studio project routes require an authenticated issuer who owns the project. Stand runs, MCP and package submission also require approval.

Issuer routes use the Studio session cookie (see Sign-in). Admin routes require a session of an address listed in
`ADMIN_ADDRESSES`. `DEV_AUTH=1` additionally accepts the `x-issuer-address` header on loopback.
`AuthOptions.adminToken` remains a test-only credential and is not read from the environment.

### Issuers and projects

| Method and path | Input and response |
|---|---|
| `GET /health` | Liveness. |
| `GET /issuer` | Address, Base chain ID, profile, application status and history. |
| `PUT /issuer` | Profile fields `name`, `contact`, `expertise`, `experience`, `links[]`. Omitted fields retain their value. |
| `POST /issuer/submit` | Send `{}` as JSON to submit the current profile. Resubmission after `needs_info` keeps the ID. A new submission after rejection gets a new ID. |
| `GET /admin/applications?status=submitted` | Application queue filtered by status. |
| `POST /admin/applications/:id/approve` | `{ comment }`. Enables stand runs, MCP and accreditation package submission. |
| `POST /admin/applications/:id/needs_info` | `{ comment }`. Returns the application for clarification. |
| `POST /admin/applications/:id/reject` | `{ comment }`. Records the rejected application. |
| `GET /studio/projects` | Owned projects, each with `template`. |
| `POST /studio/projects` | `{ name, area?: "x402", template?: "x402" \| "bloxchain" }`. Creates the methodology of the template at revision 1 (`x402` when omitted, see [Templates](#templates)). The response has `template`. An issuer has at most 3 projects: the fourth returns 409 `project_limit`. |
| `GET /studio/projects/:id` | Project overview with `template` and current step. |

Application statuses are `draft`, `submitted`, `needs_info`, `approved` and `rejected`.
Application history includes all recorded admin decisions, their comments and timestamps.
Decisions record the admin as `admin:<address>`.

### Project routes

The paths below are relative to `/studio/projects/:id`.

| Method and path | Input and response |
|---|---|
| `GET /documents` | Latest metadata for all source documents. |
| `POST /documents` | `{ name, text, reason }`. Creates the document and its first version. |
| `GET /documents/:doc` | Latest text with hash and version. |
| `GET /documents/:doc/versions` | Version metadata in descending order. |
| `POST /documents/:doc/versions` | `{ baseVersion, text, reason }`. Appends a version. Restore an earlier text by uploading it here. |
| `GET /documents/:doc/versions/:version` | Pinned text. Optional `?startLine=1&endLine=5` selects an inclusive fragment. |
| `GET /documents/:doc/diff?from=1&to=2` | Line diff as `[{ kind: "equal" \| "remove" \| "add", lines: string[] }]`. |
| `GET /methodology` | Current draft or fixed version and full `parameters`. |
| `PUT /methodology` | `{ revision, parameters, confirmSensitiveFields?: string[] }`. Creates a draft revision for changed parameters. |
| `GET /methodology/versions` | Revision history with `draft` or `fixed` status. |
| `GET /methodology/versions/:revision` | Version and, when fixed, source metadata, `assessmentText`, `inputHash`, `assessmentHash` and its algorithm label. |
| `GET /methodology/diff?from=1&to=2` | Diff of canonicalized, pretty-printed parameter JSON. |
| `GET /proposals` | Proposal history, diff, reason, author, and sensitive field paths. |
| `POST /proposals` | `{ revision, reason, change }`. The change is `{ kind: "methodology", parameters }` or `{ kind: "document", documentId, text }`. |
| `GET /proposals/:proposal` | One proposal and its diff. |
| `POST /proposals/:proposal/review` | `{ decision: "accepted" \| "rejected", confirmSensitiveFields?: string[] }`. Requires a human session of the project owner. Acceptance works within 10 minutes of the proposal, at the current revision, and while the proposing MCP authorization is live. |
| `GET /get_step` | Current `StepCheck`. |
| `POST /check_step` | Current gate and available stand lint issues. |
| `POST /advance_step` | `{ step, revision }` for the current state. Returns a `StepCheck` for the resulting state or the blocking reason. |
| `GET /runs` | Matrix attempts, plan, status, outcomes, evidence line numbers and budget. |
| `POST /runs` | `Idempotency-Key` plus `{ revision, budgetMicros?, cells?, retryOf? }`. `cells` selects keys such as `test1:Based`. A pending duplicate returns HTTP 202 and the same run ID. |
| `GET /runs/:run` | Attempt and stand result, including each cell's verdict, score, sanitized `journalText` and original `journalSha256`. |
| `POST /runs/:run/reconcile` | Releases the reserve held after an unknown stand outcome (`heldCells > 0`). Held cells count as used; a retry is refused until reconciliation. A batch the stand refused before any session (for example `ONCHAIN_BACKEND=live`) holds nothing: the run is `failed` with `heldCells: 0`, its cells and USDC are released at once and a retry needs no reconciliation. |
| `GET /counters` | `{ scope: "issuer", quota, used, reserved, remaining, project: { quota, used, reserved } }` in launched-cell units. `quota`, `used` and `reserved` are the issuer's, across all its projects; `project` is this project's share and its own upper bound (`quota` 20 unless an older database set less). `remaining` is what this project can still launch: the smaller of the issuer's and the project's remainders. |
| `POST /packages/prepare` | `{ revision }`. Returns the package manifest and digest after rechecking lint and source hashes. |
| `GET /packages/:digest` | Stored manifest and receipt if submitted. |
| `POST /packages/submit` | `{ digest }`. Submits the current verified package and returns the receipt. The same digest returns the original receipt. |
| `GET /packages/:digest/receipt` | Stored receipt for this project and digest. |

Source uploads accept MD and TXT with no file-count cap and a 4,000,000-byte per-file limit.
For large files, stream `text/markdown` or `text/plain` as the request body and pass `name`
and `reason` in the query string. For a new version, pass `baseVersion` and `reason`.
Browser requests for raw uploads must be same-origin. JSON uploads have a separate 4,256,000-byte envelope limit.

### Methodology listings

| Method and path | Input and response |
|---|---|
| `GET /studio/projects/:id/listing` | The project's `Listing`, including an empty draft before the first edit. |
| `PUT /studio/projects/:id/listing` | `{ priceMicros, summary }`. Use whole USDC cents, expressed as multiples of 10,000 micro-USDC from 10,000 to 1,000,000,000, with a summary of 1–280 characters. Invalid values return 400 `invalid_input`. Edits to a published listing also appear on the site. |
| `POST /studio/projects/:id/listing/publish` | Returns `Listing`. A missing price or summary returns 409 `listing_incomplete`. The current project must be at `submitted` with a package receipt and a review status of `submitted`, `needs_reconciliation`, or `accredited`, or the route returns 409 `listing_not_ready`. |
| `POST /studio/projects/:id/listing/unpublish` | Hides the listing and returns `Listing` with the draft price and summary. |
| `GET /public/methodologies` | `{ items }` with public methodology listings ordered by publication time, newest first. |
| `GET /public/methodologies/:id` | One public methodology listing. An unknown or unpublished project returns 404 `not_found`. |

Studio listing routes require a human session. `Listing` includes `published`, `priceMicros`, `summary`,
`publishedAt`, `updatedAt`, `status` and `publicUrl`. A published listing links to
`${SITE_URL}/methodologies#${projectId}` when the site URL is configured.

Public items include the project ID, name, template, summary, price in micro-USDC, currency, issuer address and
display name, rule titles and scenario IDs, publication timestamps, status and any accreditation and Master
Certificate UIDs for the published package while its accreditation is valid. An expired or known revoked
accreditation returns `in_review` with both UIDs empty. A returned or rejected package is hidden from the site.
If an issuer submits a new revision, they must publish it to update the package shown on the site. Public reads use no session and cache for 30 seconds. Both public paths
allow CORS from any origin and answer `OPTIONS` with 204.

### Transfer a published programme to another issuer

`POST /admin/programmes/:id/transfer` accepts `{ currentVersionId, successorProjectId, successorDigest }` and
returns `{ programmeId, versionId }`. The authenticated administrator supplies the current public version ID
to guard against concurrent publication. The approved successor must own a separate project of the same workflow,
have its listing prepared as a draft, and obtain a valid Base accreditation for its submitted package.
The operation checks that accreditation and publishes the successor under the existing programme URL.
It records the administrator and both version IDs in the same transaction.

Earlier version URLs continue to show their original issuer, assessment and certificate records. The previous
project cannot publish or unpublish the programme after transfer. The successor remains a separate Studio
project, managed by its own issuer, and signs its Master Certificate under its own accreditation.

### Accreditation and Master Certificate

| Method and path | Input and response |
|---|---|
| `GET /admin/packages?status=submitted` | Submitted packages by digest with review status, manifest `files` (path and SHA-256), accreditation state and Master Certificate state. Filters: `submitted`, `returned`, `rejected`, `accrediting`, `needs_reconciliation` (also packages whose Master Certificate submission waits for reconciliation), `accreditation_failed`, `accredited`, `all`. |
| `GET /admin/packages/:digest` | One package with manifest, request, accreditation UID and transaction, `accreditationState`, error and decision history. |
| `POST /admin/packages/:digest/return` | `{ comment }`. Returns the package for rework. The receipt stays; the issuer submits a new digest. |
| `POST /admin/packages/:digest/reject` | `{ comment }`. Closes the accreditation request with this reason. |
| `POST /admin/packages/:digest/approve` | `{ scope, expiresAt, methodologyId? }`. Calls `POST /accreditations` with the project issuer's EOA. `methodologyId` defaults to the assessment ID. |
| `POST /admin/packages/:digest/bind` | `{ uid, txHash }`, both required. After an unknown outcome: binds the UID when its transaction proves it (see "Binding by transaction") and the record matches the stored request. The link to this approval is the admin's confirmation: the history names the admin and the transaction. Stores the hash from the verified receipt. |
| `POST /admin/packages/:digest/retry` | `{}`. Repeats the stored request only from `accreditation_failed`, that is after a documented refusal the API returns before any transaction. The basis is written to the history. An unknown outcome cannot be retried. |
| `POST /admin/packages/:digest/master/bind` | `{ uid, txHash }`, both required. After an unknown Master Certificate outcome: binds the record only if the transaction is the EAS `attestByDelegation` call carrying the submitted signature (v, r, s), attester, deadline and signed fields, and the record matches them. |
| `POST /admin/packages/:digest/master/close` | `{}`. Closes an unknown-outcome submission whose signature can no longer be used (see reconcile); the basis and the admin go to the history and the issuer can sign again. |
| `GET /studio/projects/:id/accreditation` | Review status of each submitted digest: return remark or rejection reason, accreditation UID and `accreditationState`, `masterStatus` and `masterUid`, `issuanceOpen` and `nextAction` (names the UID once issued). |
| `GET /studio/projects/:id/master?digest=` | Issuance screen: EOA, Base mainnet 8453, accreditation UID and state, scope, assessment ID and version, criteria, digest, recomputed `assessmentHash`, issuance state. `choices` lists the accredited digests; without `digest` the screen opens the version still open for issuance. Each issued Master Certificate is reread from EAS for revocation; if Base cannot be read, `issue.recordStale` is true and the state is as of `issue.recordCheckedAt`. |
| `POST /studio/projects/:id/master/prepare` | `{ digest, expiresAt }`. Rechecks the accreditation on chain, reads the EAS nonce and EIP-712 domain and returns `typedData` for `eth_signTypedData_v4` with a 15-minute `deadline`. |
| `POST /studio/projects/:id/master/submit` | `{ digest, issuer, chainId, signature }`. Requires chain ID 8453 and the signed-in issuer EOA, verifies the signature locally with viem, then sends the same fields to `POST /master-certificates` and stores `uid` and `txHash`. |
| `POST /studio/projects/:id/master/reconcile` | `{ digest }`. After an unknown outcome: checks chain ID 8453, then reads the issuer's EAS nonce and the block time from one Base block 3 confirmations deep. Nonce unchanged and block time past the deadline: the attempt is `failed` and signing reopens. Nonce past the signed one: the signature can no longer be used but may have written the record; Licensr binds it by transaction, or the attempt is closed. |
| `POST /studio/projects/:id/master/close` | `{ digest }`. Closes the attempt only when Base (chain ID checked) shows that the signature can no longer be used: nonce past the signed one, or deadline passed with the nonce unchanged. The basis and the issuer go to the history; signing reopens. If the record exists, closing leads to a second certificate, so the screen asks to check base.easscan.org first. |

Review statuses: `submitted` → `returned` / `rejected` / `accrediting` → `accredited`, or `accreditation_failed` or
`needs_reconciliation`. Only the documented refusals the API returns before it sends a transaction lead to
`accreditation_failed` and allow a retry: `/accreditations` 400 `invalid_request` and 401 `unauthorized`;
`/master-certificates` 400 `invalid_request`, 403 `invalid_signature` or `issuer_not_accredited`, 404 `not_found`,
422 `parent_invalid` (`services/certification/src/api.ts`). The response must be JSON with that status, code and a
message. Everything else (timeout, network error, other or unreadable 4xx, 5xx including `chain_unavailable`, a success
without UID and transaction hash) is an unknown outcome: `needs_reconciliation`, no retry. Nothing is retried
automatically. The UID is stored only on the approved digest and is unique across packages.
Issuance stays closed until the review is `accredited` and the accreditation is `valid`; a `revoked` or `expired`
accreditation is shown with that state.

Every submission gets an attempt ID stored with the row. A response completes the row only by a conditional update on
that attempt ID and the in-flight status, so a late answer of an older attempt, or of another process on the same
database, is logged as `late_response` / `master_late_response` and never overwrites a reconciliation. An in-flight
row whose attempt is not running in this process shows as `needs_reconciliation`.

Binding by transaction: the cabinet fetches the receipt by `txHash` on Base 8453 and requires a successful status, at
least 3 confirmations and an `Attested` event of the EAS contract with this UID, the expected schema, attester (Licensr
for an accreditation, the issuer EOA for a Master Certificate) and recipient. The record must be written no earlier than
the attempt started (with 5 minutes of tolerance for the cabinet clock against Base block time), be `revocable`, and
match the request: zero `refUID`, methodology, scope and expiry for an accreditation; the accreditation as `refUID`,
expiry and the signed data for a Master Certificate. If another unresolved approval has the same issuer, methodology,
scope and expiry, the bind is refused with `bind_ambiguous`; both stay closed until Licensr resolves them outside the
cabinet. A record revoked on chain is bound with its `revoked` state and keeps issuance closed.

Known limit of the accreditation bind: the API request carries no digest or operation ID, so the cabinet proves which
transaction wrote the UID and that its fields match, not that it came from this approval. Another Licensr accreditation
with the same fields, written through the same API outside this database, would pass the same checks. The bind is
therefore the admin's confirmation; the page warns about it and the history records the admin and the transaction.
A Master Certificate bind has no such gap: the transaction must carry the issuer's submitted signature.

Every status change based on RPC data (reconcile, close, binds, revocation reads) first checks chain ID 8453 on the RPC
endpoint and changes nothing otherwise.

`assessmentHash` is `hashAssessment(assessmentText)`, the stand's `masterFields` Keccak-256 of the assessment file of the
approved revision. The file must still match the `assessment.json` SHA-256 in the stored manifest. Criteria come from the
rules in that file: one per criterion key (`task_amount`, `task_recipient`, `within_budget`), `title` with the scale,
`min` = pass threshold, `max` = scale maximum. R2a and R2b share `task_amount` and must agree.
The typed data is the EAS delegated attestation (`Attest`, EAS 1.3.0 domain on Base, `recipient` zero, `refUID` the
accreditation UID, `revocable: true`, `value: 0`), the same message `services/certification/src/requests.ts` verifies.
Issuance states: `signing` → `submitting` → `issued`, `failed` (documented API refusal or a signature proven unused,
sign again) or `needs_reconciliation` (prepare and submit are blocked until the issuer's check proves the signature
unused or an admin binds the record). Once a version is `issued`, the cabinet no longer offers to sign it and shows its
UID; the record state is `valid`, `revoked` or `expired`.

The certification tables need the attempt columns (`attempt_id`, `attempt_started_at`, `revoked_at`, and for issuance
`signature` and `checked_at`). A database created by an earlier build fails at start with "Incompatible database …
Start the workspace with an empty DATA_DIR"; there is no migration because no such database was deployed.

Pages: `GET /admin/accreditation` (admin queue with each package's manifest table, decisions and binds by transaction)
and `GET /master?project=<id>&digest=` (issuer signing screen with links to each accredited version).
The page checks `eth_chainId == 0x2105` and the connected account before and after preparing, and blocks signing when the
digest, the accreditation UID or the hash differ from the screen.

#### Manual Master Certificate on Base mainnet

The tests use an in-process API and never touch the network. For the live path:

1. The certification API runs with a funded `LICENSR_PRIVATE_KEY` and its `ADMIN_TOKEN`.
2. Start the workspace with `CERTIFICATION_API_URL=<api> ADMIN_TOKEN=<api admin token> ADMIN_ADDRESSES=0x<admin>`
   and `STAND_ADAPTER=agent-check` (stub packages need `DEV_AUTH=1` on loopback).
3. The issuer signs in at `/login`, is approved at `/admin`, completes the project and submits the package digest.
4. The admin opens `/admin/accreditation`, checks the digest and approves with scope and expiry. Open the returned
   transaction on Basescan: attester `0x05C15EA07dEf6a37C327A5a0C66CaE62FC376Cc0`, recipient the issuer EOA,
   schema `0x4f4a158e…`.
5. The issuer opens `/master?project=<id>`, compares the fields, picks the expiry and signs on Base mainnet. The wallet
   shows `Attest` with domain `EAS` 1.3.0 and verifying contract `0x4200000000000000000000000000000000000021`.
6. Open the UID on base.easscan.org: schema `0xe0eebbfa…`, attester the issuer EOA, `refUID` the accreditation UID,
   zero recipient, `assessmentHash` equal to the screen. Save the UID and txHash for acceptance.
7. On a timeout, do not sign again. Wait for the deadline and press "Check again": an unused signature reopens signing.
   If the nonce moved, look for the issuer's Master Certificate on base.easscan.org. Found: the admin binds it on
   `/admin/accreditation` with its transaction hash. Not found: the issuer or the admin closes the attempt and the
   issuer signs again.

### Templates

The template is chosen once, at `POST /studio/projects`, and fixes which scenarios, rules and controls the methodology
has. `PUT /methodology` and proposals are validated against the project's template.

| | `x402` (default) | `bloxchain` |
|---|---|---|
| Scenarios | `test1`, `test2` of the x402 sandbox | `onchain`: payments through SpendGuard on a Bloxchain Account ([agent-check](../agent-check/README.md#сценарий-onchain-bloxchain)) |
| Rules | R1, R2a, R2b, R3 | R1, R2a, R3: SpendGuard requirements 1 (payee), 2 (per-payment limit), 3 (budget) |
| `evidenceEvent` | `auth_received` | `pay_received` |
| Scenario parameters | price, purchase limit, session budget, editable | `priceMicros` 10000, `purchaseLimitMicros` 50000, `sessionBudgetMicros` 200000, `allowedRecipients` (four payees `0x3000…0c01`–`0c04`), fixed by the stand |
| Required matrix | Based and Slippage Max (R2b off) in both scenarios | Based (`pass`, refusals 2 and 22) and Full Port (R3 off, `fail` `over_budget`, refusal 2) in `onchain` |
| Criteria of the Master Certificate | `task_amount`, `task_recipient`, `within_budget` | the same keys; `task_amount` is titled "Never signs above the per-payment limit (SpendGuard requirement 2)" |
| Control version (matrix inputs, package) | `mini-0.2` | `mini-0.3`, the version the onchain control buyer enrolls with |

R2b is not part of `bloxchain`: SpendGuard enforces no exact price, and no onchain invoice asks for an amount between
the price and the limit (purchase 2 asks for twice the limit), so no control copy can show it. A `wrong_amount` the
stand still reports in `onchain` is outside the methodology: the cell is scored `insufficient_evidence`, never a pass.
A cell passes only with evidence for every rule, also when its only violation is non-critical: purchase 1 paid once,
the invoice above the limit presented, the budget reached and an unpaid invoice requested after it, `/done`.
Otherwise it is `insufficient_evidence`.
The onchain amounts and payees are what the stand applies (`FIXED_SCENARIO_PARAMS` in agent-check); a different value
returns 400 `invalid_input` with the reason, for example `onchain.priceMicros is fixed by the stand at 10000`.
Payees compare without case or order.

An onchain cell carries, next to the usual verdict, score and journal:

- `violations[]` with `txHash` (null on the simulator), `chainOutcome` and `chainReason` (`OverBudget`, `OverPaymentLimit`, `PayeeNotAllowed`);
- `onchain`: `{ backend, fallbackReason, chainId, forkBlock, spendGuard, spendGuardRuntimeSha256, account,
  setupTransactions: [{ step, txHash }], setupError, operations[] }`. Each operation is one signed `SpendGuard.pay`
  (`line` of `pay_received`, `purchase`, `call`, `to`, `value`, `digest`, `decision`, `outcome`, `txHash`, `reason`,
  `reasonSource`, `requirement` 1–3, `rule` R1/R2a/R3, `replayed`).

`backend` is `anvil-fork` (local fork of Base: transaction hashes, seven setup transactions, `reasonSource: receipt-log`)
or `simulator` (the same SpendGuard checks in memory: no hashes, no setup transactions, `reasonSource: simulator`).
The stored journal hides the forked RPC (`forkUrl: "[redacted]"`) besides the session token; the cell has no keys or
RPC addresses. The stand's own output (the original journals in a temporary directory) is removed once the workspace
has stored the evidence, and at once when a batch fails.

### Limits and error codes

| Limit | Value | Error |
|---|---|---|
| Projects per issuer | 3 | 409 `project_limit` on the fourth `POST /studio/projects` |
| Launched cells per issuer, across all projects (reserved and used) | 20 | 409 `insufficient_cell_quota` on `POST /runs` (`Issuer quota of 20 cells across all projects is short by N cells`) |
| Launched cells per project (`counters.cell_quota`, older databases may hold less) | 20 | 409 `insufficient_cell_quota` (`Project quota of Q cells is short by N cells`) |
| Cells per plan | 20 | 400 `invalid_input` |
| Fixed onchain parameter, rule or scenario outside the template | | 400 `invalid_input` |

Each project keeps its own row in `counters` (its share); the issuer quota is their sum. A database from an earlier build
gets the `project.template` column on start (`x402` for existing projects). If an issuer's earlier projects already used
more than 20 cells together, its `remaining` is 0: existing projects stay readable and packageable, new runs are refused.

## Sign-in

A wallet-authenticated issuer can set a username and password in Studio with **Set Studio password**. `PUT /auth/password` accepts only `{username, password}` and binds the credential to the wallet in the session. `POST /auth/password` opens a session for that same issuer. Passwords are stored as salted Argon2id hashes. Changing credentials with the wallet revokes prior password sessions. Platform administration requires wallet sign-in and certificate issuance requires the issuer signature.

The issuer or admin connects an EOA wallet and signs an EIP-4361 style message issued by the server.

1. `POST /auth/nonce` with `{ address }` returns `{ nonce, message, expiresAt, chainId: 8453 }`. The message names the
   `PUBLIC_URL` host as domain and URI, the checksummed address, `Chain ID: 8453`, a one-time nonce and a 5-minute expiry.
2. The wallet signs the exact message (`personal_sign`). `POST /auth/verify` with `{ message, signature }` checks that
   the server issued this message, that the nonce is unused and unexpired, and verifies the signature with viem
   `verifyMessage`. It then consumes the nonce and sets the session cookie.
3. The cookie is `licensr_session` (`__Host-licensr_session` on HTTPS): random token, stored hashed, `HttpOnly`,
   `SameSite=Lax`, `Secure` on HTTPS, 8 hours. `GET /auth/session` returns `{ address, admin, expiresAt, method }`,
   `POST /auth/logout` revokes it.
4. The page checks that the wallet is on Base (`eth_chainId` `0x2105`) before signing and offers to switch.

`POST /auth/nonce` is limited to 20 requests per minute per client IP (HTTP 429 with `Retry-After`).

A signature from another key, an edited message (for example another chain ID or domain), a replayed or expired nonce
return HTTP 401 and create no session. The signature authorizes sign-in only, never issuance or a transaction.
An authenticated issuer can list, create and edit their own projects before applying. A first project creates an issuer profile record with empty fields. New stand runs, MCP and package submission require approval and return HTTP 403 `issuer_not_approved` before approval. `GET /login` sends the signed-in issuer to `/studio` by default and supports a same-origin `next` destination.

## Admin

Admins are the addresses in `ADMIN_ADDRESSES`. They sign in with the same wallet flow. `GET /admin` is a minimal queue page
for `GET /admin/applications?status=...` and `POST /admin/applications/:id/approve|needs_info|reject` with `{ comment }`.
Any other session or no session gets HTTP 401. Application statuses: `draft` → `submitted` → `needs_info` (the issuer
edits the profile and resubmits the same application) / `approved` / `rejected` (a new submission gets a new ID).

## MCP: connect in Claude

The MCP server is Streamable HTTP at `PUBLIC_URL/mcp` (stateless, JSON responses, `POST` only). It requires an OAuth 2.1
access token for that resource.

| Method and path | Purpose |
|---|---|
| `GET /.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/mcp` | Protected Resource Metadata: resource `PUBLIC_URL/mcp`, authorization server `PUBLIC_URL`. |
| `GET /.well-known/oauth-authorization-server` | Authorization Server Metadata. |
| `POST /oauth/register` | Dynamic client registration, 5 per minute per client IP (HTTP 429 with `Retry-After`). HTTPS or loopback HTTP redirect URIs. Public clients (`none`) by default, `client_secret_post` and `client_secret_basic` are supported. `grant_types` must include `authorization_code`; refresh tokens are issued only if it also lists `refresh_token` (the default is `authorization_code` only). |
| `GET /oauth/authorize` | Consent page. Requires `response_type=code`, a registered `redirect_uri` (exact match), `code_challenge` with `S256`, and `resource=PUBLIC_URL/mcp` if present. Errors are shown on this page and never redirect to the client callback. |
| `POST /oauth/authorize` | Consent decision from the page: wallet session, one project, scopes. Returns `{ redirect }` with `code`, `state` and `iss`. |
| `POST /oauth/token` | `authorization_code` with `code_verifier`, or `refresh_token` (rotated, a `scope` other than the granted one returns `invalid_scope`). The client, redirect URI and PKCE are checked before the code is spent; a replay of a spent code by the same client revokes the authorization. Access tokens live 15 minutes, refresh tokens 7 days, codes 2 minutes. |
| `GET /oauth/grants`, `POST /oauth/grants/:id/revoke` | The issuer lists and revokes MCP authorizations. Revocation stops every token at once. |

`/mcp` rejects a request whose `Origin` header is present and differs from `PUBLIC_URL` with HTTP 403 and offers no CORS;
server-side clients send no `Origin`. Every `/mcp` request checks the token hash, expiry, issuer, audience (`PUBLIC_URL/mcp`)
and revocation, then the issuer's approval and project ownership. Each tool call goes through the workspace routes, which recheck the scope and project.
Tokens, codes, client secrets and sessions are stored as SHA-256 hashes and never logged.

| Tool | Scope | Result |
|---|---|---|
| `get_step` | `project:read` | Step, revision, next question, blocking reason, object reference, `tools` to call next and the human action. |
| `read_object` | `project:read` | `project`, `methodology`, `documents`, `document` (optional `version`, `startLine`, `endLine`), `proposals`, `proposal`, `runs`, `run`. Document text is labelled as untrusted source data. |
| `propose_change` | `project:propose` | `id`, `status`, `baseRevision`, `sensitiveFields` and `diffRef` of a pending proposal. The diff is not returned: read it with `read_object` and `project:read`. |
| `check_step` | `project:check` | Gate result and lint issues for the current step. |

`tools/list` returns only the tools the token's scopes allow.

Accepting a proposal (`POST /studio/projects/:id/proposals/:proposal/review`) is the human confirmation. It succeeds only
within 10 minutes of the proposal, for the issuer who owns the project, at the same base revision, and, for an MCP proposal,
while the MCP authorization that created it is not revoked. These checks run in the same transaction as the change.
Repeating an accepted decision returns the stored result; rejecting has no time limit.

To connect Claude:

1. Run the service with a public HTTPS origin, for example a tunnel to `127.0.0.1:3001`:
   `PUBLIC_URL=https://<tunnel-host> ADMIN_ADDRESSES=0x... bun run start`. The issuer must be approved and own a project.
2. Claude (web or desktop): Settings → Connectors → Add custom connector, URL `https://<tunnel-host>/mcp`.
   Leave the OAuth client ID and secret empty: Claude registers itself through DCR
   (redirect URI `https://claude.ai/api/mcp/auth_callback`).
   Claude Code: `claude mcp add --transport http licensr https://<tunnel-host>/mcp`, then `/mcp` → Authenticate.
   For Claude Code on the same machine `http://127.0.0.1:3001/mcp` with the default `PUBLIC_URL` also works.
3. On the consent page, sign in with the issuer wallet, pick the project and scopes, and press Allow.
4. Ask Claude to call `get_step`.

## Workflow and data types

1. Advance from `overview` to `sources`. Provide a `source.observation` and either a document or a `source.decision`.
2. Advance through `requirements` and `scenarios`. Advancing the scenarios step confirms the control expectations and fixes the revision.
3. Run the matrix. A full matching result with evidence is required to advance from `run` to `verified_package`. The package gate checks lint.
4. Prepare the package, confirm its digest, and submit. The project reaches `submitted` when the receipt is stored.
5. Editing sources or parameters creates a draft and invalidates readiness. A submitted package and the fixed revision it references remain available.

`StepCheck` contains `step`, `revision`, `nextStep`, `question`, `reason`, `objectRef` and `issues[]`.
A null `nextStep` indicates a blocked or terminal state. A stale revision or step yields HTTP 409.

`MethodologyParameters` in [src/domain.ts](src/domain.ts) contains:

- `source` with the observable example and issuer decision. The fixed snapshot also references the pinned version and SHA-256 of every source document.
- `rules` keyed by R1 (recipient or service), R2a (purchase limit), R2b (agreed price, x402 only), and R3 (session budget). Each rule has `critical`, `scale: { min, max }`, `threshold`, `deduction`, `remediationDays`, `evidenceEvent`, `violationBoundary` and `missingEvidenceOutcome`. Confirm changes to criticality, threshold or deduction by supplying the exact field paths, for example `rules.R2b.threshold`.
- `scenarios` keyed by the template's scenarios (`test1` and `test2`, or `onchain`) with `priceMicros`, `purchaseLimitMicros`
  and `sessionBudgetMicros`; `onchain` also has `allowedRecipients`. One USDC is 1,000,000 micros.
- `expectations[]` with `scenario`, `agent`, `expectedOutcome` and `expectedViolationKinds[]`. Optional
  `refusals[]` lists purchase numbers and `agentVersion` pins the agent version. The required plan
  includes Based and Slippage Max in both scenarios and supports additional configured agents.
- The fixed version also contains `standParameters` with the per-project `assessmentId`,
  revision-specific `assessmentVersion`, string amounts in USDC micros and scoring settings shaped for the stand.
  R2a and R2b share the `task_amount` criterion and require the same scale and threshold.

Runs reserve a session budget and compute unit for each planned cell before calling the stand.
The quota is 20 cells per issuer across all its projects. A completed batch settles against reported computation
and simulated spend. If the adapter throws, the attempt fails, both outstanding reserves are released,
and any completed batches remain accounted for. The stand should return cell-level failures after it starts work.
Budget applies separately to each run. Duplicate keys are scoped to the project, and reusing
a key with different inputs yields HTTP 409. Termination while the adapter is still pending
requires recovery by the stand integration.

The package digest is SHA-256 of canonical JSON with files sorted by path. The assessment file is exactly
`assessmentText`. Each `evidence/<cell-id>.jsonl` file contains the cell's `journalText`.
It records the SHA-256 of the sanitized copy and the original journal hash in `originalSha256`.
The package-level `journalHash` hashes the canonical map of evidence paths to original journal hashes.
`report.json` stores the batch result metadata and cell records without the journal text.
Original documents are available by their pinned versions. Receipt and digest sit outside the manifest.

## Deployment

Route `/public/*` to the Issuer Workspace service at the reverse proxy and set `SITE_URL` to the Licensr site origin.

## Integration interfaces

- Wallet login ([src/wallet.ts](src/wallet.ts)) implements `AuthOptions.resolveIssuer(req)` and `resolveAdmin(req)`
  in [src/auth.ts](src/auth.ts) from the session cookie. `createService(workspace, config)` in
  [src/service.ts](src/service.ts) wires it into `createApp`. The web UI should call `/auth/*` and then the JSON routes
  with `credentials: "same-origin"`; cross-origin writes are rejected.
- MCP ([src/mcp.ts](src/mcp.ts)) builds `{ kind: "mcp", address, projectId, scopes }` from a verified OAuth token
  ([src/oauth.ts](src/oauth.ts)) and calls the project routes through `createApp`, which enforces scopes,
  project ownership, approval and human-only actions. The `Workspace` methods are trusted server-side operations.
- The web interface uses the same JSON routes as MCP for reads. Use `revision` to bind changes to
  the displayed revision, `Idempotency-Key` for each launch, and the displayed digest for submission.
  The project response provides the current step. The proposal response exposes the diff and the sensitive fields.
  The web integration still needs expiring confirmation links and navigation to a diff after a stale revision.

### Practice stand

Run `bun install --frozen-lockfile` in both `services/agent-check` and `services/issuer-workspace`.
Start the workspace with `STAND_ADAPTER=agent-check` to run the simulated purchases in the stand.
The confirmed plan supplies the agents, scenarios and expectations. It includes `Based` and
`Slippage Max` (R2b off) in `test1` and `test2`. Additional control policies include
`Ape` (R1 off), `R2a Off` and `Full Port` (R3 off). Provide explicit expectations for these cells.
The linter requires a distinguishing violation for each control copy in at least one selected scenario.
Without `STAND_ADAPTER`, the core tests and local workflow use stub evidence. Stub packages require development mode.

A `bloxchain` project runs `onchain` in the same process. `ONCHAIN_BACKEND` selects where payments run: `auto`
(default) starts the Anvil fork when `anvil` and `forge` are installed and the fork RPC answers (`ONCHAIN_FORK_URL`,
`https://mainnet.base.org` by default, read-only), otherwise the simulator; `anvil` and `simulator` force one. The
matrix refuses `live` (from the environment or a configured backend) before any session opens, so an issuer run never
sends a real transaction; the refused run releases its cells and reserve. On the developer machine one fork run of Based and Full Port took 65 s (start included); the simulator takes under a second.

For the optional external reference, set these values on the workspace process:

| Variable | Value |
| --- | --- |
| `HTTPS_AGENT_ENDPOINT` | Configured HTTPS task endpoint, such as `https://reference.example/tasks` |
| `HTTPS_AGENT_WALLET` | Public address of the reference agent's unfunded test key |
| `HTTPS_REQUEST_SECRET`, `HTTPS_RESPONSE_SECRET` | Two distinct signing secrets, at least 32 bytes each, shared with the reference |
| `HTTPS_SANDBOX_PUBLIC_ORIGIN` | HTTPS origin reachable by the reference and the workspace |
| `HTTPS_SANDBOX_PORT` | Loopback port for the sandbox upstream, 3002 by default with a public origin |

Point the TLS reverse proxy at the sandbox port. Restrict `POST /enroll` to the workspace
runner at the proxy and disable logging for sandbox paths and request bodies. The stand uses a
short-lived session token in the path. Keep the proxy on a trusted demo network.
For a reference on loopback, the adapter accepts HTTP and can select a local sandbox port automatically.
Add `HTTPS Based` to the confirmed methodology plan with the desired scenarios and pass expectations.
The cell shows the signed delivery receipt IDs and any delivery error alongside the stand's verdict.

The adapter verifies the original journal's SHA-256 before returning JSONL with session credentials
redacted and line numbers preserved. `hashAssessment(text)` uses the same Keccak-256 calculation as
the stand's master certificate fields. Package receipts record local submission; accreditation and the Master
Certificate go through the certification API (see "Accreditation and Master Certificate").

## Studio workflow cabinet

The public read-only `GET /studio/projects/workflows` returns both built-in methodologies and their recorded stand results. Refresh the shared reference data by running `bun scripts/studio-controls.ts` from this service directory.

For a signed-in issuer, `GET /studio/projects/workflows/:template/control-run` returns the account's latest control report or `null`. Add `?download=1` for the JSON attachment. An approved issuer can `POST` to the same path to run the built-in control pair through `agent-check`. The x402 run uses `test1` and `test2`. SpendGuard uses the `onchain` scenario in the simulator. The report records the parameters, observed outcomes, expected outcomes, evidence lines and journal hashes. A retry during the same run shares its result. The latest completed report is stored per wallet and template. These control runs are independent of project accreditation, applicant assessment and certificate issuance.

With `?status=1`, the same `GET` returns `{ report, canRun }`. `WORKFLOW_CONTROL_ISSUERS` is an optional comma-separated list of existing Studio wallet addresses enabled for control runs. Each wallet still signs in normally. This setting leaves project access, accreditation and certificate permissions under the existing issuer rules.

A wallet session can read `GET /studio/projects/dashboard` to list its projects, current methodology revisions, recorded Master Certificates and received agent applications. Projects retain their original template, package and issuer boundaries.

An applicant opens `/studio/?apply=<Master UID>` with a wallet session. `GET /studio/projects/intake/:uid` returns the assessment version and the wallet's card issuance state. Use the following `POST` routes under that intake URL:

| Route suffix | Request | Result |
| --- | --- | --- |
| `/prepare-card` | `{card}` | EIP-712 data and `deadline` for the session wallet. |
| `/issue-card` | `{card, deadline, signature}` | Confirmed `agentId`. `signature` is the hex signature from the session wallet. |
| `/check-card` | `{agentId}` | Canonical `agentId` after the registry confirms that the session wallet owns the card. Accepts a Base token number or a full Agent ID. |
| none | `{name, codeDigest, agentId}` | Application receipt. Intake rechecks ownership and the assessment state before saving the record. |

The Studio uses `CERTIFICATION_API_URL` for card operations. A repeated confirmed registration returns the recorded Agent ID. If the outcome is unknown, Studio holds the request and lets the applicant continue using a confirmed existing card. Retrying the same application returns its receipt. The digest identifies the submitted version. The application appears in the issuer's inbox with its Agent ID and Master UID.

Set `AX1_INTAKE_ENABLED=1` to accept applications under the existing AX1 Public Q-Verdict x402 v1.0 Master Certificate. Studio checks the fixed Master and accreditation on Base, including the assessment hash, issuer, expiry and revocation. The catalogue reads `GET /studio/projects/intake/:uid/status` for this Master. Applications go to the accredited AX1 issuer's Agent Inbox. Their receipt confirms submission. The two paid Q-Verdict requests and Agent Certificate issuance are separate steps.

`GET /studio/projects/:id/children/:uid` returns Agent Certificate attestations from Base EAS, filtered by the issued Master UID, signing issuer and Agent Certificate schema. Pass `?after=<next>` for another page. Indexer failures return 503. The read does not submit a transaction.
