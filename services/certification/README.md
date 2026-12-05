# Licensr certification service

The certification API runs over EAS on Base. EAS supplies certificate status.
STORY-0005 uses separate private and public Vercel Blob stores to publish each
manifest after issuance is confirmed.

- API contract: [certification-api](../../internal/wiki/architecture/contracts/certification-api.md)
- Schemas and network: [eas-schemas](../../internal/wiki/architecture/contracts/eas-schemas.md)
- Env, keys, hosting: [deployment](../../internal/wiki/architecture/deployment.md)
- Commands: [development](../../internal/wiki/architecture/development.md)

| Path | Purpose |
|---|---|
| `src/index.ts` | App from env; default export for Vercel Functions |
| `src/server.ts` | Local Node server (`npm run dev`) |
| `src/api.ts` | Certification, manifest profiles, and public verification |
| `src/schemas.ts` | Schema strings, encoding, `criteria` / `results` validation |
| `src/stand.ts`, `src/stand-page.ts` | Demo page at `/stand` and its `/stand/*` routes (on when `STAND_*` keys are set) |
| `src/manifest.ts`, `src/manifest-profile.ts` | Canonical JSON, content digest, issuer's assessment-specific validation rules |
| `src/manifest-store.ts`, `src/manifest-publication.ts` | Private issuance records, public manifests and publication retry |
| `src/consent.ts` | Holder consent EIP-712 (`signHolderConsent`, signer recovery) |
| `src/holders.ts` | Certificates by presentation key via the EAS GraphQL indexer |
| `src/verify.ts` | Chain check (pure function) |
| `src/eas.ts` | EAS client (`Chain` interface) |
| `src/requests.ts`, `src/issuer.ts` | Shared attestation builders, issuer EIP-712 signing |
| `scripts/register-schemas.ts` | Register the three schemas (`--dry-run` prints UIDs offline) |
| `scripts/issuer.ts` | Issuer CLI: sign and call the API (`fields.json` must include `criteria` for master; `manifest`, `results`, `holderSignature`, `holderDeadline` for agent; `consent` signs the holder part — example in [development](../../internal/wiki/architecture/development.md)) |
| `scripts/e2e.ts` | End-to-end scenario on Base mainnet |
| `test/` | vitest, no network (in-memory EAS fake) |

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
