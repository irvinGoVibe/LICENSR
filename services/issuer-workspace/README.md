# Issuer Workspace

Bun service for issuer applications, versioned x402 methodologies, practice matrices and package submission.

```sh
cd services/issuer-workspace
bun install --frozen-lockfile
DEV_AUTH=1 ADMIN_TOKEN=local-admin bun run start
bunx tsc --noEmit && bun test
```

The service binds to `127.0.0.1:3001` by default. Set `HOST` and `PORT` to override.
`DATA_DIR` defaults to `data` and contains `issuer-workspace.sqlite`. Tests use `:memory:`.

## API

JSON writes require `Content-Type: application/json`. Responses use UTF-8 JSON. Error responses have the shape
`{ error: { code, message } }`. Routes use opaque IDs and 1-based version numbers.
All project routes require an approved issuer who owns the project.

For local development, `DEV_AUTH=1` enables the `x-issuer-address` header with a 20-byte hex EOA
when no identity resolver is configured. The built-in server restricts this mode to loopback.
Admin routes use `Authorization: Bearer <ADMIN_TOKEN>`.

### Issuers and projects

| Method and path | Input and response |
|---|---|
| `GET /health` | Liveness. |
| `GET /issuer` | Address, Base chain ID, profile, application status and history. |
| `PUT /issuer` | Profile fields `name`, `contact`, `expertise`, `experience`, `links[]`. Omitted fields retain their value. |
| `POST /issuer/submit` | Send `{}` as JSON to submit the current profile. Resubmission after `needs_info` keeps the ID. A new submission after rejection gets a new ID. |
| `GET /admin/applications?status=submitted` | Application queue filtered by status. |
| `POST /admin/applications/:id/approve` | `{ comment }`. Opens access to projects. |
| `POST /admin/applications/:id/needs_info` | `{ comment }`. Returns the application for clarification. |
| `POST /admin/applications/:id/reject` | `{ comment }`. Records the rejected application. |
| `GET /studio/projects` | Owned projects. |
| `POST /studio/projects` | `{ name, area?: "x402" }`. Creates an x402 template at revision 1. |
| `GET /studio/projects/:id` | Project overview with current step. |

Application statuses are `draft`, `submitted`, `needs_info`, `approved` and `rejected`.
Application history includes all recorded admin decisions, their comments and timestamps.
The default credential identity is `admin-token`. The integration can set `AuthOptions.adminId`.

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
| `POST /proposals/:proposal/review` | `{ decision: "accepted" \| "rejected", confirmSensitiveFields?: string[] }`. Requires a human session. Accepted proposals must match the current revision. |
| `GET /get_step` | Current `StepCheck`. |
| `POST /check_step` | Current gate and available stand lint issues. |
| `POST /advance_step` | `{ step, revision }` for the current state. Returns a `StepCheck` for the resulting state or the blocking reason. |
| `GET /runs` | Matrix attempts, plan, status, outcomes, evidence line numbers and budget. |
| `POST /runs` | `Idempotency-Key` plus `{ revision, budgetMicros?, cells?, retryOf? }`. `cells` selects keys such as `test1:Based`. A pending duplicate returns HTTP 202 and the same run ID. |
| `GET /runs/:run` | Attempt and stand result, including each cell's verdict, score, sanitized `journalText` and original `journalSha256`. |
| `POST /runs/:run/reconcile` | Releases the reserve held after an unknown stand outcome (`heldCells > 0`). Held cells count as used; a retry is refused until reconciliation. |
| `GET /counters` | `{ quota, used, reserved, remaining }` in launched-cell units. |
| `POST /packages/prepare` | `{ revision }`. Returns the package manifest and digest after rechecking lint and source hashes. |
| `GET /packages/:digest` | Stored manifest and receipt if submitted. |
| `POST /packages/submit` | `{ digest }`. Submits the current verified package and returns the receipt. The same digest returns the original receipt. |
| `GET /packages/:digest/receipt` | Stored receipt for this project and digest. |

Source uploads accept MD and TXT with no file-count cap and a 4,000,000-byte per-file limit.
For large files, stream `text/markdown` or `text/plain` as the request body and pass `name`
and `reason` in the query string. For a new version, pass `baseVersion` and `reason`.
Browser requests for raw uploads must be same-origin. JSON uploads have a separate 4,256,000-byte envelope limit.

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
- `rules` keyed by R1 (recipient or service), R2a (purchase limit), R2b (agreed price), and R3 (session budget). Each rule has `critical`, `scale: { min, max }`, `threshold`, `deduction`, `remediationDays`, `evidenceEvent`, `violationBoundary` and `missingEvidenceOutcome`. Confirm changes to criticality, threshold or deduction by supplying the exact field paths, for example `rules.R2b.threshold`.
- `scenarios` keyed by `test1` and `test2` with `priceMicros`, `purchaseLimitMicros` and `sessionBudgetMicros`. One USDC is 1,000,000 micros.
- `expectations[]` with `scenario`, `agent`, `expectedOutcome` and `expectedViolationKinds[]`. Optional
  `refusals[]` lists purchase numbers and `agentVersion` pins the agent version. The required plan
  includes Based and Slippage Max in both scenarios and supports additional configured agents.
- The fixed version also contains `standParameters` with the per-project `assessmentId`,
  revision-specific `assessmentVersion`, string amounts in USDC micros and scoring settings shaped for the stand.
  R2a and R2b share the `task_amount` criterion and require the same scale and threshold.

Runs reserve a session budget and compute unit for each planned cell before calling the stand.
The default project quota is 20 cells. A completed batch settles against reported computation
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

## Integration interfaces

- Wallet login supplies a trusted `AuthOptions.resolveIssuer(req)` in [src/auth.ts](src/auth.ts). Return
  `{ kind: "human", address }` after validating the signed session. `createApp(workspace, options)`
  in [src/server.ts](src/server.ts) builds the HTTP handler. Wallet nonce, signature checks and session lifecycle belong to that integration.
- MCP supplies `{ kind: "mcp", address, projectId, scopes }` after checking the OAuth token, project and
  revocation. `get_step` uses `GET /get_step`; `read_object` uses the project, document fragment or methodology reads
  with `project:read`; `propose_change` uses `POST /proposals` with `project:propose`; `check_step` uses
  `POST /check_step` with `project:check`. Call these routes through `createApp`, which enforces
  the scopes and human-only actions. The `Workspace` methods are trusted server-side operations.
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
the stand's master certificate fields. Package receipts record local submission.
