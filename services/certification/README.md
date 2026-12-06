# Licensr certification service

The certification API runs over EAS on Base. EAS supplies certificate status.
STORY-0005 uses separate private and public Vercel Blob stores to publish each
manifest after issuance is confirmed.
STORY-0006 adds ERC-8004 agent cards, identity binding, public profiles and certification feedback.

- API contract: [certification-api](../../internal/wiki/architecture/contracts/certification-api.md)
- Schemas and network: [eas-schemas](../../internal/wiki/architecture/contracts/eas-schemas.md)
- Env, keys, hosting: [deployment](../../internal/wiki/architecture/deployment.md)
- Commands: [development](../../internal/wiki/architecture/development.md)

| Path | Purpose |
|---|---|
| `src/index.ts` | App from env; default export for Vercel Functions |
| `src/server.ts` | Local Node server (`npm run dev`) |
| `src/api.ts` | Certification, manifest profiles, ERC-8004 agent cards and profiles, and ENS verification |
| `src/schemas.ts` | Schema strings, encoding, `criteria` / `results` validation |
| `src/stand.ts`, `src/stand-page.ts` | Demo page at `/stand` and its `/stand/*` routes (on when `STAND_*` keys are set) |
| `src/manifest.ts`, `src/manifest-profile.ts` | Canonical JSON, content digest, issuer's assessment-specific validation rules |
| `src/manifest-store.ts`, `src/manifest-publication.ts` | Private issuance records, public manifests and publication retry |
| `src/consent.ts` | Holder consent EIP-712 (`signHolderConsent`, signer recovery) |
| `src/holders.ts` | Certificates by presentation key via the EAS GraphQL indexer |
| `src/verify.ts` | Chain check (pure function) |
| `src/eas.ts` | EAS client (`Chain` interface) |
| `src/erc8004.ts` | ERC-8004 registry client, registration files and EIP-712 card request signing |
| `src/card-metadata.ts` | Read registration JSON from supported `tokenURI` values |
| `src/requests.ts`, `src/issuer.ts` | Shared attestation builders, issuer EIP-712 signing |
| `scripts/register-schemas.ts` | Register the three schemas (`--dry-run` prints UIDs offline) |
| `scripts/issuer.ts` | Issuer CLI: sign and call the API (`fields.json` must include `criteria` for master; `manifest`, `results`, `holderSignature`, `holderDeadline` for agent; `consent` signs the holder part — example in [development](../../internal/wiki/architecture/development.md)) |
| `scripts/e2e.ts` | End-to-end scenario on Base mainnet |
| `test/` | Vitest with in-memory EAS and ERC-8004 fakes |

## ERC-8004 agent cards (STORY-0006)

Use `signAgentCard` with the presentation key to sign a `POST /agent-cards` request.
Licensr pays for the Base registration and transfers the record to that key.
Use the returned `agentId` in the certificate request and assessment report. A
holder who already owns a Base ERC-8004 registration can use that ID directly.
Set `PUBLIC_URL` for the profile and certificate verification links embedded
in the registries. The default is `https://licensr-certification.vercel.app`.

On `/stand`, use **Agent owner → Issue an ERC-8004 agent card** to sign with the
demo holder key and fill the certificate form's agent ID. Use the returned
profile link to view the agent JSON and verified certificate status. Run
`npm test` for offline coverage. `npm run e2e` uses real ETH on Base mainnet and
writes persistent records.

## Manifest setup

Once a Master Certificate exists, its issuer can register the public profile.
Do this before distributing the format or issuing the first agent certificate
under that Master Certificate.

```sh
npm run issuer -- profile <master-uid> <profile.json>
curl -fsS "$API_URL/master-certificates/$MASTER_UID/manifest-profile" -o profile.json
npm run --silent manifest -- profile.json inputs.json > manifest.json
```

For example, a profile for a client without a model can declare which public
settings are accepted.

```json
{
  "version": "api-client-v1",
  "allowModelFree": true,
  "configSchema": {
    "type": "object",
    "required": ["maxAttempts"],
    "properties": { "maxAttempts": { "type": "integer", "minimum": 1 } },
    "additionalProperties": false
  }
}
```

The owner selects local artifacts in `inputs.json`. File paths are resolved
relative to that file. The generator hashes file bytes with SHA-256, hashes the
canonical map of orchestration artifact names and hashes, and writes only the
public manifest JSON. Use stable logical artifact names and include only
publishable settings. The API uses Keccak-256 over that canonical JSON as
`codeDigest`.

```json
{
  "model": null,
  "systemPromptFile": null,
  "orchestrationFiles": { "client": "./dist/client.js" },
  "tools": [{ "name": "verdict", "version": "v1" }],
  "knowledge": [],
  "config": { "maxAttempts": 4 },
  "permissions": ["verdict:submit"]
}
```

The holder's `consent` signature covers issuance and publication. For a
retryable submission, save the signed body locally with restricted access and
submit that same file again if issuance is pending or the response was lost.

```sh
umask 077
npm run --silent issuer -- agent-sign fields.json > signed.json
npm run issuer -- agent-submit signed.json
```

The public JSON is available through `GET /manifests/:codeDigest`. The
certificate verification response carries the recomputed match flag.

## ENS names and public verification (STORY-0004)

Open `/verify` to look up a certificate by Licensr ENS subname or by presentation
wallet. The card uses the existing Base EAS certificate chain. It shows
assessment results, links to the issuer and EAS records, and a BaseScan
transaction link when the indexer has it. The work-history panel reflects the
current availability of that feature.

Set `ETH_RPC_URL` to an Ethereum mainnet endpoint. `ENS_PARENT_NAME` defaults to
`licensr.eth`. The trusted Licensr wallet must own the parent. For publishing, the
name needs a dedicated ENSv2 Permissioned Resolver without a subregistry or default
record bundle. Prepare the resolver with ENS tooling and link it to the parent.
The same Licensr Ethereum account should be the sole writer for this resolver.
Every issuance checks for an unused record at a fixed Ethereum block and uses the
signer's nonce from that block. Each name is published in a single multicall.

The ENS publishing script supports a read-only availability and USDC quote:

```sh
npm run ens-publish -- quote
```

For initial registration with the prepared resolver, set `ENS_RESOLVER_ADDRESS`,
a private random `ENS_REGISTRATION_SECRET`, and `ENS_REGISTRATION_MAX_USDC`.
`commit` and `register` are dry runs until supplied with `--send`. Use the same
settings for both steps. After committing, wait for the registrar's minimum
commitment age before running registration. The wallet needs ETH for gas and
Ethereum mainnet USDC for the registration.

```sh
npm run ens-publish -- commit --send
npm run ens-publish -- register --send
npm run ens-publish -- root --send
npm run ens-publish -- issuer <issuer-label> <issuer-accreditation-uid> --send
```

`root` adds the Base address to the prepared parent if it has no records.
`issuer` validates the accreditation in Base EAS and writes the issuer's Base
address plus `io.licensr.accreditation`. Without `--send`, these commands print
the intended records.

Once the issuer name resolves, enable `ENS_WRITES_ENABLED=true` on the issuing
service. After publishing an Agent Certificate in EAS, request its optional ENS
name via the authenticated `POST /names` endpoint:

```json
{ "certificateUid": "0x…", "label": "relay", "issuerName": "issuer.licensr.eth" }
```

The service checks EAS validity, the issuer address and accreditation, and name
availability. It publishes the presentation address, `io.licensr.certificate`, and
`io.licensr.issuer`. Names issued for a Base ERC-8004 agent also carry
`io.licensr.agentId`. An optional supplied MCP or web endpoint is stored as a
text record. Verify with `GET /names/relay.licensr.eth/verify` or open `/verify`.
Wallet search still works for certificates issued without ENS names.

The [`RESERVED_AGENT_LABELS`](src/ens.ts) list applies to automatic naming,
`POST /names`, and rename destinations. Each entry is a single ENS label.

`PUT /agents/:tokenId/name` accepts the current `previousName` and the new
`name` with admin authentication. It checks both the name's ERC-8004 binding
and the token's current owner before writing. For older names without an agent
ID record, the service checks Licensr's certification feedback on Base. If the
binding cannot be established, it returns `422 previous_name_mismatch`.

If an Ethereum write times out, resolve the name before retrying. Revocation is
read from EAS on verification and does not require an ENS write.
See [the API contract](../../internal/wiki/architecture/contracts/certification-api.md#расширение-ens)
and [ENSv2 subname docs](https://docs.ens.domains/ensv2/subnames/).

## Reassess a changed version (STORY-0007)

Set `PUBLIC_URL` to the target certification service. The issuer uses
`ISSUER_PRIVATE_KEY` locally to sign a program for the original Master Certificate.
The program must include one task per criterion. For a master with a single
`accuracy` criterion that allows a score of 8, a minimal program is:

```json
{
  "freeRun": true,
  "tasks": [{ "criterion": "accuracy", "input": { "add": [1, 2] }, "expected": 3, "score": 8 }]
}
```

```sh
npm run reassessment -- program <master-uid> program.json
```

On `/verify`, find the previous certificate and open **Reassess a changed version**.
Download the issuer’s profile, generate the new manifest, compare the hashes, and
sign the start request with the certificate holder wallet on Base. The API also
supports starting a run from an agent with `HOLDER_PRIVATE_KEY` set locally:

```sh
npm run reassessment -- start <previous-certificate-uid> manifest.json
npm run reassessment -- read <run-id>
npm run reassessment -- submit <run-id> responses.json
```

Execute the tasks in the agent’s environment. For the example above,
`responses.json` contains `{"accuracy":3}`. After submission, the holder can
refresh the run in the browser or use `read` again. For issuance, give the issuer
the new manifest and the complete saved `report`. Use its `results` as the
certificate scores and sign with the ordinary issuer and holder flow described
above. See the [API contract](../../internal/wiki/architecture/contracts/certification-api.md#повторная-аттестация).
# Public AX1 agent assessment (v1.1)

The programme card directs the agent to `GET /agent-assessments/ax1`. The response gives the active Master, the manifest profile and the API URLs. The agent signs the start request with its Base wallet, then links its ERC-8004 ID or signs a sponsored registration. See the [public API contract](../../internal/wiki/architecture/contracts/certification-api.md#публичная-аттестация-агента-ax1).

The agent pays AX1 directly for one verdict. Licensr verifies the paid operation, matching Base token and exact 20,000 native USDC units, then checks `Transfer` and the attempt's `AuthorizationUsed` nonce in the same Base receipt. The AX1 issuer signs the Agent Certificate, which expires 30 days after the issuance request. Retrying completion uses the same recorded issuance request. The published manifest is the version signed at start, with the holder's separate consent to issuance and publication.

To enable this flow, issue the v1.1 Master under AX1's accreditation with the fields in `ax1AgentProgramme` and `assessmentHash = reportHash(ax1AgentProgramme)`. The existing v1.0 Master requires two verdicts. For agents implemented as clients without a model, the issuer publishes a signed manifest profile with `allowModelFree: true` before enabling admission. Configure `AX1_AGENT_ASSESSMENT_*` and both manifest stores. LICENSR signs the raw JSON request to the AX1 gateway with its Ed25519 key. The gateway verifies the signature against the LICENSR public key and uses the AX1 issuer wallet to sign a Base EAS Agent Certificate under the specified Master.
