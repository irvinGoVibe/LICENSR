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
