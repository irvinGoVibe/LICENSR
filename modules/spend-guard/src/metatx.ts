import { MetaTransactionBuilder, MetaTransactionSigner, TxAction, type MetaTransaction } from '@bloxchain/sdk';
import { basicAccountAbi } from '@bloxchain/sdk/abi';
import { encodeFunctionData, type Address, type Chain, type Hex, type PublicClient } from 'viem';
import { NonceConflict, relaySnapshot, sendOnSnapshot, type Snapshot } from './chain.js';
import type { SpendContext } from './context.js';

/** What a record executes: `target.call(selector ‖ params)` with `gasLimit` forwarded. */
export interface ExecutionIntent {
  target: Address;
  selector: Hex;
  params: Hex;
  operationType: Hex;
  gasLimit: bigint;
}

export interface MetaSigner {
  address: Address;
  key: Hex;
}

/**
 * Signs a request-and-approve meta-transaction with the SDK `MetaTransactionSigner`:
 * the Account's own view builds the EIP-712 digest and the key signs that raw digest (no EIP-191 prefix).
 * `requester` is the signer; the deadline is absolute (latest block time + ttl).
 */
export async function signMetaTx(
  client: PublicClient,
  chain: Chain,
  account: Address,
  handlerSelector: Hex,
  intent: ExecutionIntent,
  signer: MetaSigner,
  ttlSec = 600n,
): Promise<MetaTransaction> {
  const { timestamp } = await client.getBlock();
  const metaParams = MetaTransactionBuilder.createMetaTxParams(
    account,
    handlerSelector,
    TxAction.SIGN_META_REQUEST_AND_APPROVE,
    timestamp + ttlSec,
    0n,
    signer.address,
    BigInt(chain.id),
  );
  const txParams = MetaTransactionBuilder.createTxParams(
    signer.address,
    intent.target,
    0n,
    intent.gasLimit,
    intent.operationType,
    intent.selector,
    intent.params,
  );
  const s = new MetaTransactionSigner(client, undefined, account, chain);
  const unsigned = await s.createUnsignedMetaTransactionForNew(txParams, metaParams);
  return s.signMetaTransaction(unsigned, signer.address, signer.key);
}

export type Handler =
  | 'requestAndApproveExecution'
  | 'guardConfigBatchRequestAndApprove'
  | 'roleConfigBatchRequestAndApprove'
  | 'updateTimeLockRequestAndApprove';

export const handlerCall = (handler: Handler, metaTx: MetaTransaction): Hex =>
  encodeFunctionData({ abi: basicAccountAbi, functionName: handler, args: [metaTx] } as never);

/** Estimates the outer transaction as the broadcaster (at a snapshot when given). Throws when the Account would revert. */
export function estimateHandler(ctx: SpendContext, account: Address, handler: Handler, metaTx: MetaTransaction, snap?: Snapshot) {
  return ctx.publicClient.estimateGas({
    account: ctx.broadcaster.address,
    to: account,
    data: handlerCall(handler, metaTx),
    blockNumber: snap?.number,
  } as never);
}

/**
 * Owner-side broadcaster send (setup): a fresh snapshot per try; a nonce conflict with another
 * instance is retried on the next snapshot. `gas` is explicit: the Account catches a reverting inner
 * call (record FAILED, outer tx succeeds), so an estimate alone can leave the inner call short of gas.
 */
export async function sendHandler(ctx: SpendContext, account: Address, handler: Handler, metaTx: MetaTransaction, gas: bigint): Promise<Hex> {
  return ctx.lock(`sender:${ctx.broadcaster.address}`, async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await sendOnSnapshot(ctx, await relaySnapshot(ctx), account, handlerCall(handler, metaTx), gas);
      } catch (e) {
        if (!(e instanceof NonceConflict) || attempt >= 5) throw e;
        await new Promise((r) => setTimeout(r, 1_000));
      }
    }
  });
}

export const gasWithInner = (estimate: bigint, innerGas: bigint) => estimate + (innerGas * 64n) / 63n + 60_000n;
/** Config batches forward all remaining gas to the Account itself; give them room. */
export const batchGas = (estimate: bigint) => (estimate * 3n > 1_500_000n ? estimate * 3n : 1_500_000n);
