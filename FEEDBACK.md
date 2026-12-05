# Bloxchain Builder Feedback · LICENSR

LICENSR uses a governed BasicAccount per agent assessment. The owner configures permissions,
the agent signs a narrow payment action, and the broadcaster submits it. SpendGuard enforces
USDC recipient, per-payment and total limits. The assessment consumes the outcome from the chain.

## Integration feedback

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
