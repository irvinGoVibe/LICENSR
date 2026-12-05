# ENS integration feedback

Licensr uses a parent name and resolver-managed subnames to make on-chain agent
certificates discoverable by name. Agent and issuer addresses are resolved for
Base, and a small set of ENS records connects the names to Base EAS.

The distinction between the resolver's per-name record bundle and its default
bundle matters for issuing names. An application needs to tell whether a label
already has its own records, even if none of its application-specific keys are
set. The documented `getRecordId` check and atomic resolver multicall gave us
separate operations for those cases. A complete guide that combines parent
setup, detection of occupied wildcard labels, and an atomic initial write would
bring these steps together for integrators.

The registrar quote and deployed ABI were checked against Ethereum mainnet.
Publication and end-to-end verification across both mainnets are pending.
