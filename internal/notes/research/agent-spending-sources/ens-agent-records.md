---
schema_version: 2
id: "NOTE-0014"
project: "licensr"
kind: "note"
title: "ENS standards for AI agent identity, certificates and payee verification (state as of 2026-12-04)"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: null
sources: []
approved_by: null
approval_ref: null
source_system: "file"
source_id: "agent-spending-source-ens-agent-records"
source_url: null
source_revision: null
occurred_at: "2026-12-04"
feature_ids: []
---

# ENS standards for AI agent identity, certificates and payee verification (state as of 2026-12-04)

> Исходная заметка исследователя (AI-агент) от 04.12.2026, на английском. Сводка и вывод на русском: [исследование](../agent-spending-assessment-research.md). Сверено вручную только то, что перечислено в сводке.

Sources were read directly from the ENSIP repo (`github.com/ensdomains/ensips`, branch `master`, fetched 2026-12-04) and from ENS docs (`docs.ens.domains/llms-full.txt`, fetched 2026-12-04). Rendered pages live at `https://docs.ens.domains/ensip/<n>`. ENSv2 doc quotes were taken from the combined `https://docs.ens.domains/llms-full.txt`; the per-page URLs given for them (permissioned-resolver, permissioned-registry, eth-registrar, indexing, ensv2-readiness) are the docs' own internal link paths, but I opened only `/ensv2`, `/ensv2/overview` and `/learn/deployments` directly.

Status summary:

| ENSIP | Title | Status in repo front matter | Created | Record type |
|---|---|---|---|---|
| 24 | Arbitrary Data Resolution | draft | 2025-09-25 | new `data(bytes32,string)` resolver profile |
| 25 | AI Agent Registry ENS Name Verification | draft | 2025-10-02 | text |
| 26 | Agent Text Records | draft | 2025-05-17 | text |
| 27 | Node Classification and Metadata | draft | 2025-12-15 | text / data |
| 28 | ENS Name Owned Accounts | draft | 2026-08-13 | data (ENSIP-24) |
| 31 | Payment Preferences | draft | 2026-09-10 | data (ENSIP-24) |
| 29 (PR #85, not merged) | Text Record Attestations | open PR | 2026-08-31 | text |
| unnumbered (PR #90, not merged) | Record Verification | open PR, draft | 2026-10-20 | text |
| 5, 9, 11, 19 | Text records / multichain addr / EVM coinType / L2 primary names | final | — | — |

## ENSIP-31 Payment Preferences: record keys, value format, payee address, combination with addr records

### Takeaway
ENSIP-31 (draft) defines one ENSIP-24 **data** record, key `payment-preference`, whose value is a delimiter-free concatenation of ERC-7930 interoperable addresses identifying accepted **assets** (token contract + chain, or chain-only for the native asset). It contains **no payee address**: the spec says the receiving address is resolved separately for the selected chain, i.e. via ENSIP-9/11 `addr(node, coinType)`.

### Cited Findings
- Front matter: `status: draft`, `created: '2026-09-10'`, contributors premm.eth, workemon.eth, track Ecosystem. — [ENSIP-31 source](https://github.com/ensdomains/ensips/blob/master/ensips/31.md), [rendered](https://docs.ens.domains/ensip/31)
- Key: "A name publishes an ENSIP-24 data record on its own node under the key: `payment-preference`". — [ENSIP-31](https://github.com/ensdomains/ensips/blob/master/ensips/31.md)
- Value: "The value MUST contain zero or more entries concatenated directly, without delimiters: `E1 || E2 || ... || En`". "For entries identifying the same asset, earlier entries indicate a higher chain preference. The order does not express a preference between different assets. An absent or empty record expresses no preference." — [ENSIP-31](https://github.com/ensdomains/ensips/blob/master/ensips/31.md)
- Non-exclusive: "Clients MUST NOT interpret an asset's absence as meaning that the recipient cannot accept it." — [ENSIP-31](https://github.com/ensdomains/ensips/blob/master/ensips/31.md)
- Entry format: "Each entry MUST be an ERC-7930 Interoperable Address (Version 1)", either a token Interoperable Address or a "Chain Identifier (an Interoperable Address with a zero-length target address)" for the native asset. "Wrapped native assets MUST use an Interoperable Address identifying their token contract and chain." — [ENSIP-31](https://github.com/ensdomains/ensips/blob/master/ensips/31.md)
- Payee address is out of scope: "Entries identify assets. The recipient's receiving address is resolved separately for the selected chain." — [ENSIP-31](https://github.com/ensdomains/ensips/blob/master/ensips/31.md)
- Parsing: "Clients MUST ignore the entire record if any entry is malformed." "Clients MUST NOT use any entries unless the entire record has been successfully parsed and validated." — [ENSIP-31](https://github.com/ensdomains/ensips/blob/master/ensips/31.md)
- Example entries: USDC on Ethereum `0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48` (27 bytes); USDC on Base `0x0001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda02913` (28 bytes); native ETH on Ethereum `0x00010000010100` (7 bytes). — [ENSIP-31](https://github.com/ensdomains/ensips/blob/master/ensips/31.md)
- Security: "Listing an asset as accepted does not prove that it is authentic or safe. Clients should verify the asset and recipient before sending funds." — [ENSIP-31](https://github.com/ensdomains/ensips/blob/master/ensips/31.md)
- ENSIP-24 data profile: `function data(bytes32 node, string calldata key) external view returns (bytes memory)`, ERC-165 id `0xecbfada3`; resolvers MUST emit `DataChanged(bytes32 indexed node, string indexed indexedKey, string key, bytes indexed indexedData)`; optional `supportedDataKeys(bytes32)` id `0x29fb1892`. Status draft. — [ENSIP-24](https://github.com/ensdomains/ensips/blob/master/ensips/24.md)
- ENSIP-11 (final): EVM coinType = `0x80000000 | chainId`; reverse = `0x7fffffff & coinType`. — [ENSIP-11](https://github.com/ensdomains/ensips/blob/master/ensips/11.md)
- Computed with that formula: Base (chainId 8453) coinType = **2147492101**; Base Sepolia (chainId 84532) coinType = **2147568180**; Ethereum Sepolia (11155111) = 2158638759. (Arithmetic from the ENSIP-11 formula, not a quoted table.) — [ENSIP-11](https://github.com/ensdomains/ensips/blob/master/ensips/11.md)
- ENSIP-19 (final) defines a default EVM coinType `0x8000_0000` (`chainId = 0`, "the default EVM chain") with a "Default Address" fallback, and says "Clients must remove all logic related to default address and name handling" when deprecating mainnet `addr()` as an implicit default; it also notes "Most resolvers do not implement the default address logic". — [ENSIP-19](https://github.com/ensdomains/ensips/blob/master/ensips/19.md)
- ENSIP-28 states ENSIP-9 "resolves one address per chain, which suits a payment address", and that "The name's address records remain its payment addresses"; owned accounts "SHOULD NOT" receive funds. — [ENSIP-28](https://github.com/ensdomains/ensips/blob/master/ensips/28.md)

### Inferences
- For an x402 payTo check, ENSIP-31 contributes only "is this asset+chain acceptable/preferred". The address equality check must use `addr(node, 2147492101)` for Base or `addr(node, 2147568180)` for Base Sepolia, compared case-insensitively to x402 `payTo`. If the chain-specific addr is empty, a client that follows ENSIP-19 may fall back to the default coinType `2147483648`; whether to accept the mainnet `addr(node)` (coinType 60) as fallback is a policy choice, and ENSIP-19 discourages it.
- Optional extra check: parse `payment-preference` and confirm the x402 `asset` (e.g. USDC on Base `0x833589fcd6edb6e08f4c7c32d4f71b54bda02913`, ERC-7930 chain ref `0x2105`) appears in the list. Absence is not a rejection signal per the spec.
- Because `payment-preference` is a `data()` record, the service's resolver must implement ENSIP-24 (`0xecbfada3`). ENSv2 Permissioned Resolver has a `ROLE_SET_DATA` role (see ENSv2 section), suggesting support; the legacy v1 Public Resolver support was not verified.

### Gaps
- ENSIP-31 gives no example for Base Sepolia and no guidance on testnets.
- No ENSIP binds an x402 endpoint/host to an ENS name (i.e. proves that `https://api.example.com` is operated by `service.eth`). ENSIP-26 `agent-endpoint[web]` is a claim by the name owner, not a proof from the endpoint side; the unmerged Record Verification PR (#90) is aimed at exactly this but is not adopted.
- I did not verify whether the default ENS App can write ENSIP-24 data records.

## ENSIP-25 AI Agent Registry ENS Name Verification: key format and bidirectional check with ERC-8004

### Takeaway
ENSIP-25 (draft) defines text key `agent-registration[<registry>][<agentId>]`, where `<registry>` is the ERC-7930 hex of the registry contract; any non-empty value (recommended `"1"`) is the ENS owner's attestation that the name belongs to that registry entry. The spec defines only the registry-to-ENS direction; the other direction is the ENS name declared in the registry's agent metadata.

### Cited Findings
- Front matter: `status: draft`, `created: "2025-10-02"`, contributors premm.eth, raffy.eth, workemon.eth, ses.eth. — [ENSIP-25 source](https://github.com/ensdomains/ensips/blob/master/ensips/25.md), [rendered](https://docs.ens.domains/ensip/25)
- Key: "`agent-registration[<registry>][<agentId>]`", where "`<registry>` is the ERC-7930 interoperable address of the registry contract (hexadecimal string with `0x` prefix)" and "`<agentId>` is the registry-defined agent identifier (string) and MUST NOT contain the characters `[` or `]`." — [ENSIP-25](https://github.com/ensdomains/ensips/blob/master/ensips/25.md)
- Value: "MUST be a non-empty string. Implementations SHOULD set the value to `"1"`. ... Verification clients MUST NOT depend on the specific value beyond it being non-empty." — [ENSIP-25](https://github.com/ensdomains/ensips/blob/master/ensips/25.md)
- Flow (Registry-to-ENS): 1) obtain claimed ENS name, agentId, registry address from the registry entry; 2) construct key; 3) resolve text on claimed name; 4) non-empty means verified. "If the text record does not exist or resolves to an empty value, verification MUST fail." — [ENSIP-25](https://github.com/ensdomains/ensips/blob/master/ensips/25.md)
- Example: ERC-8004 registry on mainnet `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`, ERC-7930 `0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432`, key for agent 167: `agent-registration[0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432][167]`. — [ENSIP-25](https://github.com/ensdomains/ensips/blob/master/ensips/25.md)
- Registry requirements: stable identifiers and allowing "an ENS name to be declared as part of the agent's metadata (on-chain or off-chain)"; registries "MUST document how agent identifiers and claimed ENS names are obtained". — [ENSIP-25](https://github.com/ensdomains/ensips/blob/master/ensips/25.md)
- Security: "If an ENS name is transferred to a new owner, any existing verification text records may become stale. Clients SHOULD consider ENS name ownership changes ... and MAY apply additional freshness or revocation checks". — [ENSIP-25](https://github.com/ensdomains/ensips/blob/master/ensips/25.md)
- Open PR #76 proposes adding an `erc8004` object (`registry`, `agentId`) inside `agent-context` and an `agent-endpoint[card]` protocol value; not merged. — [PR #76](https://github.com/ensdomains/ensips/pull/76)

### Inferences
- "Bidirectional" in practice = (a) ERC-8004 entry names the ENS name (registry side), and (b) ENS name has the `agent-registration[...]` text record (ENS side). Both are needed; ENSIP-25 only specifies (b) and the lookup order.
- The record proves owner intent, not current registry-side ownership; a verifier should also check that the ERC-8004 agent still points to the same ENS name at check time.

### Gaps
- The ERC-7930 encoding of the ERC-8004 registry on Base / Base Sepolia is not given in ENSIP-25; I did not verify ERC-8004 deployment addresses on Base.

## ENSIP-26 Agent Text Records: keys

### Takeaway
ENSIP-26 (draft) defines exactly two key shapes: `agent-context` (free-form description, any format) and `agent-endpoint[<protocol>]` with protocols `mcp`, `a2a`, `web` (others MAY be used). It defines nothing about payments, certificates or trust.

### Cited Findings
- Front matter: `status: draft`, `created: "2025-05-17"`, contributors premm.eth, justghadi.eth, track Ecosystem. — [ENSIP-26 source](https://github.com/ensdomains/ensips/blob/master/ensips/26.md), [rendered](https://docs.ens.domains/ensip/26)
- `agent-context`: "Format: Any format suitable for agentic systems (plain text, Markdown, YAML, JSON, etc.)"; "MUST be published via `text(bytes32,string)` as defined in ENSIP‑5"; MAY reference ENSIP-25 records or `agent-endpoint` records. — [ENSIP-26](https://github.com/ensdomains/ensips/blob/master/ensips/26.md)
- `agent-endpoint[<protocol>]`: "A URL (e.g. `https://`, `http://`)". Protocol table: `mcp` (Model Context Protocol), `a2a` (Agent-to-Agent Protocol), `web` (Web interface or human-facing URL). "The value MUST be a valid URL, including IPFS URIs (e.g. `ipfs://{cid}`)." "Additional protocol values MAY be used as the ecosystem evolves." — [ENSIP-26](https://github.com/ensdomains/ensips/blob/master/ensips/26.md)
- Resolution: load `agent-context`; "If `agent-context` is absent, no agent context is available for that name." — [ENSIP-26](https://github.com/ensdomains/ensips/blob/master/ensips/26.md)
- "There are no security considerations specific to this ENSIP." — [ENSIP-26](https://github.com/ensdomains/ensips/blob/master/ensips/26.md)
- Competing open PRs: #71 "ENSIP-26: Agent Identity Records for Autonomous Agent Discovery", #75 "Agent Card Schema (/.well-known/agent.json)", #76 (above). None merged as of 2026-12-04. — [ensips PR list](https://github.com/ensdomains/ensips/pulls?q=is%3Apr)

### Inferences
- There is no `agent-endpoint[x402]` value in the spec; using one would be a non-standard extension permitted by "Additional protocol values MAY be used".

### Gaps
- None for the spec text itself.

## ENSIP-28 ENS Name Owned Accounts: signed consent for accounts an agent operates

### Takeaway
ENSIP-28 (draft) lists extra accounts per chain in data record `accounts[<chain-id>]` and requires, per account, a data record `accounts[<chain-id>][<account>]` = `abi.encode(uint256 expiresAt, bytes signature)` over an EIP-712 `Consent`. Owned accounts are explicitly **not payment addresses**.

### Cited Findings
- Front matter: `status: draft`, `created: "2026-08-13"`, contributors premm.eth, workemon.eth, raffy.eth. — [ENSIP-28 source](https://github.com/ensdomains/ensips/blob/master/ensips/28.md), [rendered](https://docs.ens.domains/ensip/28)
- Listing key `accounts[<chain-id>]`, chain-id "unsigned base-10 integer without leading zeros"; value `abi.encode(address account1, address account2, ...)` (32-byte words). Optional `accounts-chains` = `abi.encode(uint256 chainId1, ...)`. — [ENSIP-28](https://github.com/ensdomains/ensips/blob/master/ensips/28.md)
- Proof key `accounts[<chain-id>][<account>]`, `<account>` = `0x` + lowercase hex; value `abi.encode(uint256 expiresAt, bytes signature)`. "An account whose record is absent or empty is not verified." `expiresAt` non-zero, "valid for at most the two years preceding it". — [ENSIP-28](https://github.com/ensdomains/ensips/blob/master/ensips/28.md)
- EIP-712: domain `{ name: "ENS Name Owned Accounts", version: "1", chainId: <the chain the name's records are on> }`, no `verifyingContract`; `struct Consent { bytes32 node; uint256 accountChainId; address account; uint256 expiresAt; }`. Consent typehash `0x8dff32c14409d396587044aa7663b77f60b1d374ec13710f3f0acdc3a810a94d`; domain separators mainnet `0xefbd5fd6831eeaf1b039217878898cb25c5afb12a1789321e1e4b870d56bdab0`, Sepolia `0x0e8de794261382cbb6e04b05bebc36d7e32e3461ee7f992d81fb7236a1419cd6`. — [ENSIP-28](https://github.com/ensdomains/ensips/blob/master/ensips/28.md)
- Verification: ERC-1271 `isValidSignature` if account has code (magic `0x1626ba7e`), else `ecrecover`; each account independent. — [ENSIP-28](https://github.com/ensdomains/ensips/blob/master/ensips/28.md)
- "An owned account is not a payment address. Clients and explorers MUST NOT display the ENS name in place of the account address, and clients SHOULD NOT send funds to an owned account." — [ENSIP-28](https://github.com/ensdomains/ensips/blob/master/ensips/28.md)
- Withdrawal: "Until a proof lapses, an account cannot withdraw consent unilaterally, and removal rests with the name owner." Proofs survive name transfer. "A proof shows that the account's signer consented to the association, not that the name and the account are controlled by the same party." — [ENSIP-28](https://github.com/ensdomains/ensips/blob/master/ensips/28.md)

### Inferences
- Useful for proving that an agent's spending wallet (e.g. a smart account on Base, `accounts[8453]`) consents to be tied to the agent's ENS name; it is the standard way to tie a *payer* wallet to an identity. It should not be used to validate a *payee* `payTo`, since the spec says owned accounts are not payment addresses.
- The domain chainId is the chain where the name's records live (mainnet or Sepolia), not Base; `accountChainId` carries Base.

### Gaps
- No test vectors for Base / Base Sepolia accounts in the spec.

## Conventions for attestations / certificates / credentials in records, and revocation

### Takeaway
No merged ENSIP defines certificates or credentials. ENSIP-5 (final) allows custom keys in reverse-dot "service key" form (e.g. `io.example.*`). Two **unmerged** proposals are directly relevant: PR #85 "ENSIP-29: Text Record Attestations" (`attestations[RECORD_KEY][ATTESTER_NAME]`, third-party signed, no per-attestation revocation, attester revokes all by rotating its ENS addr) and PR #90 "Record Verification" (`verification[text][<key>]`, EIP-712 claim with `validUntil`, "No revocation").

### Cited Findings
- ENSIP-5 (final), Service Keys: "Service Keys must be made up of a reverse dot notation for a namespace which the service owns, for example, DNS names (e.g. `.com`, `.io`, etc) or ENS name (i.e. `.eth`). Service Keys must contain at least one dot." Examples `com.github`, `io.keybase`, `com.example.groups.public`. — [ENSIP-5](https://github.com/ensdomains/ensips/blob/master/ensips/5.md)
- PR #85 (open, author jmacwhyte, last updated 2026-09-14, titled "ENSIP-29: Text Record Attestations", discussion at discuss.ens.domains/t/ensip-text-record-attestations/22376). — [PR #85](https://github.com/ensdomains/ensips/pull/85), [draft file](https://github.com/ensdomains/ensips/raw/e00c3453a4ce0fec8439e2aeeea4c47cb0604efe/ensips%2Fxx.md)
  - Attester "MUST have an ENS name that resolves to its signing address"; RECOMMENDED dedicated subname e.g. `atst.example.eth`.
  - Payload: canonical DAG-CBOR map `n` (ENS name), `a` (manager address), `k` (record key), `v` (record value), `t` (issued at, Unix seconds). Signed with EIP-191 over keccak256 of encoded payload.
  - Envelope: CBOR tag `1635021684` (`0x61747374`, "atst") `[1, <timestamp t>, <65-byte signature>]`; extra fields (e.g. expiration) MAY be appended and MUST also be in the signed payload.
  - Published key: `attestations[RECORD_KEY][ATTESTER_NAME]`, e.g. `attestations[com.x][atst.example.eth]`; value `0x`-hex or base64 (SHOULD base64); MAY also be an ENSIP-24 `data()` record.
  - Validation reconstructs payload from live ENS data, so it fails if "The name transfers to a new manager", "The attested record is removed or replaced", the envelope is republished under another name, or "The attester rotates the address that its name resolves to."
  - Revocation: "this standard defines no way to revoke a single attestation. A consumer that needs freshness can apply its own policy to the issuance timestamp `t`." Compromised/fraud case: attester changes the address its ENS name resolves to, which "invalidates every attestation that the old key signed."
  - "An attestation carries no authority of its own ... a consumer MUST accept an attestation only from an attester that it trusts to verify that record type."
- PR #90 (open, author envoy1084, 2026-10-20, "Record Verification", `status: draft`). — [PR #90](https://github.com/ensdomains/ensips/pull/90), [draft file](https://github.com/ensdomains/ensips/raw/79550d9d594ac34626d606834a20bc0882346125/ensips%2Fx.md)
  - Descriptor keys: `verification[text][<key>]`, `verification[addr][<coinType>]`, `verification[contenthash]`, `verification[pubkey]`; e.g. "`agent-endpoint[mcp]` has the descriptor key `verification[text][agent-endpoint[mcp]]`".
  - Descriptor value: `ensrv1 a=<authority-version> m=<method> [u=<proof-location>]`.
  - Authority v1 is the name's owner; signs EIP-712 `ENSRecordVerification` binding name, record and exact value, with `validUntil`; domain without `verifyingContract`/`salt`, `chainId` stays `1`.
  - "A positive result MAY be cached for at most 300 seconds"; "A network failure or timeout MUST be reported as unavailable, not invalid."
  - Security: "No revocation. A claim remains valid until it expires. ... Authorities SHOULD use short validity periods."
  - Verification methods (HTTPS origin, DNS TXT, account signatures) are to be "specified separately".
- ENSIP-27 (draft) reserves global keys `class` (PascalCase role label) and `schema` (declares additional metadata keys). — [ENSIP-27](https://github.com/ensdomains/ensips/blob/master/ensips/27.md)

### Inferences
- A certificate record in the agent's name can follow PR #85's shape (issuer = attester with its own ENS name; holder publishes under `attestations[<key>][<issuer.eth>]`), but this is a proposal, not a standard; a reverse-dot custom key (ENSIP-5 service key) is the fully standards-compliant fallback.
- Neither proposal supports revoking one certificate while keeping others. Per-certificate revocation needs either (a) the issuer controlling a record it can delete (e.g. via ENSv2 setter roles or an issuer-owned subname/resolver), (b) an issuer-side registry checked at verification time, or (c) short expiry plus renewal.
- PR #85's "reconstruct from live data" design means a certificate automatically fails if the agent's name changes manager or the attested record changes, which is useful for a live gate.

### Gaps
- No status beyond "open PR" for #85 and #90; ENS forum discussion contents were not read.
- No ENSIP mentions W3C Verifiable Credentials, EAS, or a revocation list format.

## ENSv2: status, Enhanced Access Control, per-name resolvers, subname registries, costs, live-gate caveats

### Takeaway
ENSv2 is live on Ethereum mainnet (ENS blog "ENSv2 Is Live on Mainnet", Oct 27, 2026) and Sepolia runs ENSv2 contracts. Namechain L2 was cancelled in Feb 2026. Permissioned Resolver can grant `ROLE_SET_TEXT` / `ROLE_SET_DATA` for **one specific key** via `grantSetterRoles`, but the grant applies to that key on **every name served by that resolver instance**, not per name.

### Cited Findings
- Docs: "ENSv2 is live on Ethereum Mainnet and is the default deployment. The Universal Resolver and the ENS apps resolve through it, and new `.eth` registrations use the ETH Registrar." — [ENS deployments](https://docs.ens.domains/learn/deployments)
- ENS blog tag page lists "ENSv2 Is Live on Mainnet", Oct 27, 2026, and "A Closer Look at New .eth Pricing and the Grace Period", Oct 22, 2026. — [ENS blog, ens-v2 tag](https://www.ens.domains/blog/tag/ens-v2)
- Namechain cancelled, ENSv2 fully on L1 (Feb 2026). — [The Block](https://www.theblock.co/news/ecosystems/2026-02-06-ens-labs-scraps-namechain-l2-shifts-ensv2-fully-ethereum-mainnet-388932)
- Sepolia "runs the ENSv2 contracts"; legacy v1 Sepolia contracts "no longer in use". Key Sepolia addresses: UniversalResolverV2 `0x24e1d8e068620b647ca097f961a61055f4f42d72`, ETHRegistrar `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3`, PermissionedResolverImpl `0x115eb53f0c60696633855f90b138178fb40b2b2c`, VerifiableFactory `0xda70306c98e97ece36f997a21368e53298572991`, UpgradableUniversalResolverProxy `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`. Mainnet UniversalResolverV2 `0x06fdd07f007adac667177b46ab2eb9a75132cfd5`. — [ENS deployments](https://docs.ens.domains/learn/deployments)
- v1 names: "Migration is not required immediately. Unmigrated names continue to resolve through v1 via `ENSV1Resolver`." Unmigrated names lack "per-record permissions, record linking, and the new resolver". — [ENS docs, migration](https://docs.ens.domains/ensv2/overview)
- Architecture: hierarchical registries, each name can have its own subregistry; "Each account gets its own Permissioned Resolver proxy, with per-record permissions and record linking"; grace period reduced from 90 to 28 days. — [ENSv2 overview](https://docs.ens.domains/ensv2/overview)
- Resolver roles table: `ROLE_SET_ADDRESS` `1 << 0` (root or coin type), `ROLE_SET_TEXT` `1 << 4` (root or text key), `ROLE_SET_CONTENTHASH` `1 << 8`, `ROLE_SET_ABI` `1 << 12`, `ROLE_SET_INTERFACE` `1 << 16`, `ROLE_SET_NAME` `1 << 20`, `ROLE_SET_DATA` `1 << 24` (root or data key), `ROLE_LINK` `1 << 28`, `ROLE_CAN_NAME` `1 << 120`, `ROLE_UPGRADE` `1 << 124`; admin role = `role << 128`. — [Permissioned Resolver](https://docs.ens.domains/ensv2/permissioned-resolver)
- "Argument-scoped permissions (a single text key, coin type, content type, or interface ID) are granted with `grantSetterRoles(setter, account)`"; revoke with `revokeRoles(resource, roleBitmap, account)`; text/data key resource = `keccak256(bytes(key))`. Generic `grantRoles()` "is disabled on the Permissioned Resolver and always reverts". — [Permissioned Resolver](https://docs.ens.domains/ensv2/permissioned-resolver)
- "There is no per-name scoping: a role holder can write the covered records on every name served by the resolver instance." — [Permissioned Resolver](https://docs.ens.domains/ensv2/permissioned-resolver)
- Docs example: "`grantSetterRoles()` can authorize a payment service to change Bitcoin addresses without allowing it to change Ethereum addresses or avatars." — [ENS docs](https://docs.ens.domains/ensv2/permissioned-resolver)
- Subnames: "A subname owner typically uses the parent's resolver and holds no roles on it, so a `setText` from their wallet reverts with `EACUnauthorizedAccountRoles`"; options are parent-managed, `grantSetterRoles()` per key, `grantRootRoles()`, or pointing the subname at its own resolver. — [ENS docs](https://docs.ens.domains/ensv2/permissioned-resolver)
- Owning the registry token "does not automatically grant resolver roles". — [ENS docs](https://docs.ens.domains/ensv2/permissioned-resolver)
- Registry roles include `ROLE_SET_RESOLVER` `1 << 24`, `ROLE_SET_SUBREGISTRY` `1 << 20`, `ROLE_REGISTRAR` `1 << 0`, `ROLE_RENEW` `1 << 16`; token ID changes when roles change (mutable token IDs). — [Permissioned Registry](https://docs.ens.domains/ensv2/permissioned-registry)
- Pricing (ENSv2 oracle): 5+ char `.eth` $8/yr (1 yr), 4 char $160/yr, 3 char $640/yr; multi-year discounts (e.g. 5+ chars $5.50/yr at 3 years). Deploying a Permissioned Resolver is a proxy via Verifiable Factory, described as "cheap" (no figure). — [ENS docs, ETH Registrar](https://docs.ens.domains/ensv2/eth-registrar)
- Caching/live-gate guidance: don't hardcode or cache resolver address, "the resolver can be reconfigured at any point, for example when the name changes hands"; cached names only "in non-risky situations"; CCIP-Read (EIP-3668) defers resolution to gateways, and not all integrations handle it. — [ENS docs, app developers](https://docs.ens.domains/web/ensv2-readiness)
- Text changes emit `TextChanged` (ENSIP-5 resolvers) and data changes emit `DataChanged` (ENSIP-24). — [ENSIP-24](https://github.com/ensdomains/ensips/blob/master/ensips/24.md)
- Record linking: one `*Updated` event "can change the effective records of many names at once"; indexers must join node → recordId → values. — [ENS docs, indexing](https://docs.ens.domains/ensv2/indexing)

### Inferences
- To let an issuer (Licensr as accreditor, or an issuer) edit only a certificate key on an agent's name: the agent (or Licensr) deploys a dedicated Permissioned Resolver instance per agent name and calls `grantSetterRoles(setText(…, "<cert-key>", …), issuer)`. Using a shared resolver would let the issuer write that key on every name in it. Agent owners keep `ROLE_SET_RESOLVER` and can switch resolver, which effectively removes the certificate, so a gate must verify that the cert is signed by the issuer, not merely present.
- For a live payment gate, read fresh via Universal Resolver at check time (it handles CCIP-Read and ENSIP-10 wildcards); treat RPC/gateway failure as "unavailable", not "valid". Offchain (CCIP-Read) names change without on-chain events, so event-based caches are incomplete.

### Gaps
- No official gas figures for `setText`, `grantSetterRoles` or resolver deployment.
- The official "ENSv2 Is Live on Mainnet" post body was not fetched; date comes from the blog tag listing and secondary press.
- Exact public-testnet (Sepolia alpha/beta) dates not confirmed from primary source.

## Prior hackathon projects using ENS as gate for agent payments / revocation

### Takeaway
ENS-as-agent-registry with custom text records is common at 2026 ETHGlobal events (spending policies, x402 endpoints, prices in text records). I could not open ETHGlobal pages directly (HTTP 403); descriptions below come from search-result snippets and are unverified.

### Cited Findings (search snippets, not page reads)
- allowance.eth (ETHGlobal New York 2026, reported ENS prize winner): agent spending policy JSON as ENS text record `allowance.policy.v1`, enforced on-chain, on ENSv2 Sepolia alpha. — [showcase](https://ethglobal.com/showcase/allowance-eth-ejosk) (403 on fetch)
- Scoutxyz (ETHGlobal New York 2026): agent subnames with records `agent.wallet`, `agent.persona`, `agent.backing`, `agent.x402`, `agent.reputation`. — [showcase](https://ethglobal.com/showcase/scoutxyz-rwueo)
- AgentPay: custom keys `org.agentpay.role`, `org.agentpay.model`, `org.agentpay.price`. — [showcase](https://ethglobal.com/showcase/agentpay-rn9vb)
- ZUGZWANG (HackMoney 2026, reported ENS prize winner): ZK proof that the agent controls an ENS-bound identity and that amount and recipient match the 402 quote. — [showcase](https://ethglobal.com/showcase/zugzwang-tojyb)
- Assay (ETHGlobal Lisbon 2026): provider agents publish capability, price and endpoint as ENS text records; requester reads before paying. — [showcase](https://ethglobal.com/showcase/assay-26egq)
- Related non-ENS standard: IETF Internet-Draft "x402 DNS Discovery" (draft-hawkins-x402-dns-discovery-03, Aug 2026). — [IETF](https://www.ietf.org/archive/id/draft-hawkins-x402-dns-discovery-03.html)

### Inferences
- Publishing agent metadata and policy in ENS is already common; a payer-side check "payTo == addr(service.eth, coinType Base)" plus third-party-signed certificate with revocation was not visible in what I found, but the search was shallow.

### Gaps
- Showcase pages were not read (403); prize claims and key names are from search snippets only.
- No systematic survey of ETHGlobal showcase was done.
