# Licensr certification service

STORY-0001 MVP: HTTP API v0 over EAS on Base mainnet; STORY-0002 adds the agent manifest, holder consent and lookup by presentation key. No database — EAS is the source of truth.

- API contract: [certification-api](../../internal/wiki/architecture/contracts/certification-api.md)
- Schemas and network: [eas-schemas](../../internal/wiki/architecture/contracts/eas-schemas.md)
- Env, keys, hosting: [deployment](../../internal/wiki/architecture/deployment.md)
- Commands: [development](../../internal/wiki/architecture/development.md)

| Path | Purpose |
|---|---|
| `src/index.ts` | App from env; default export for Vercel Functions |
| `src/server.ts` | Local Node server (`npm run dev`) |
| `src/api.ts` | 7 API methods |
| `src/schemas.ts` | Schema strings, encoding, `criteria` / `results` validation |
| `src/stand.ts`, `src/stand-page.ts` | Demo page at `/stand` and its `/stand/*` routes (on when `STAND_*` keys are set) |
| `src/manifest.ts` | Agent manifest v0: shape check, `manifestDigest` (= `codeDigest`) |
| `src/consent.ts` | Holder consent EIP-712 (`signHolderConsent`, signer recovery) |
| `src/holders.ts` | Certificates by presentation key via the EAS GraphQL indexer |
| `src/verify.ts` | Chain check (pure function) |
| `src/eas.ts` | EAS client (`Chain` interface) |
| `src/requests.ts`, `src/issuer.ts` | Shared attestation builders, issuer EIP-712 signing |
| `scripts/register-schemas.ts` | Register the three schemas (`--dry-run` prints UIDs offline) |
| `scripts/issuer.ts` | Issuer CLI: sign and call the API (`fields.json` must include `criteria` for master; `manifest`, `results`, `holderSignature`, `holderDeadline` for agent; `consent` signs the holder part — example in [development](../../internal/wiki/architecture/development.md)) |
| `scripts/e2e.ts` | End-to-end scenario on Base mainnet |
| `test/` | vitest, no network (in-memory EAS fake) |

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
`io.licensr.issuer`. An optional supplied MCP or web endpoint is stored as a text
record. Verify with `GET /names/relay.licensr.eth/verify` or open `/verify`.
Wallet search still works for certificates issued without ENS names.

If an Ethereum write times out, resolve the name before retrying. Revocation is
read from EAS on verification and does not require an ENS write.
See [the API contract](../../internal/wiki/architecture/contracts/certification-api.md#расширение-ens)
and [ENSv2 subname docs](https://docs.ens.domains/ensv2/subnames/).
