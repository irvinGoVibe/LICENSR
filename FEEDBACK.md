# LICENSR integration feedback

## Bloxchain Builder Feedback

LICENSR uses a governed BasicAccount per agent assessment. The owner configures permissions,
the agent signs a narrow payment action, and the broadcaster submits it. SpendGuard enforces
USDC recipient, per-payment and total limits. The assessment consumes the outcome from the chain.

### Integration feedback

- The network catalog packaged with `@bloxchain/contracts` let us resolve the official factory
  for Base and test deterministic account creation on a local Base fork. Pinning the SDK and
  reading the packaged catalog kept the deployment inputs reproducible.
- A successful outer transaction can carry a failed inner Account operation. `txIdFromReceipt`
  and `readInnerOutcomes` let us report the actual outcome. A worked example that shows the
  receipt, inner record and decoded revert together would help assessment and audit integrations.
- A permission rejection can revert the entire transaction. A short guide to retaining the
  transaction hash and associating it with the assessment would help builders who use both
  event-based evidence and rejected actions.

Packages tested on a local Base fork: `@bloxchain/contracts@2.0.0` and `@bloxchain/sdk@2.0.2`.

## ENS integration feedback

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
