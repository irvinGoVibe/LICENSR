import { encodeAbiParameters, type Address, type Chain, type Hex, type PublicClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { OPERATION_TYPE, PAY_INNER_GAS, SELECTOR } from './constants.js';
import { signMetaTx, type ExecutionIntent } from './metatx.js';
import { toWire, type WireMetaTransaction } from './wire.js';

// Agent side: what an agent (or the demo agent) runs with its own key. Licensr never holds this key.

export interface AgentSignerParams {
  client: PublicClient;
  chain: Chain;
  /** The application's Account (from setup). */
  account: Address;
  /** SECRET. Agent wallet key. */
  agentKey: Hex;
  ttlSec?: bigint;
}

const amountParams = (to: Address, amount: bigint) =>
  encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [to, amount]);

export async function signExecution(p: AgentSignerParams, intent: ExecutionIntent): Promise<WireMetaTransaction> {
  const signer = privateKeyToAccount(p.agentKey);
  const meta = await signMetaTx(p.client, p.chain, p.account, SELECTOR.requestAndApproveExecution, intent, {
    address: signer.address,
    key: p.agentKey,
  }, p.ttlSec);
  return toWire(meta);
}

/** A payment through SpendGuard.pay — the only call AGENT_SPENDER may sign. */
export function signPayment(p: AgentSignerParams & { spendGuard: Address; payee: Address; amount: bigint }) {
  return signExecution(p, {
    target: p.spendGuard,
    selector: SELECTOR.pay,
    params: amountParams(p.payee, p.amount),
    operationType: OPERATION_TYPE.pay,
    gasLimit: PAY_INNER_GAS,
  });
}

/**
 * A direct USDC.transfer from the Account, bypassing SpendGuard. The Account rejects it (NoPermission);
 * the relay sponsors this probe once per application so the rejection is on chain.
 */
export function signDirectTransfer(p: AgentSignerParams & { usdc: Address; to: Address; amount: bigint }) {
  return signExecution(p, {
    target: p.usdc,
    selector: SELECTOR.transfer,
    params: amountParams(p.to, p.amount),
    operationType: OPERATION_TYPE.transfer,
    gasLimit: PAY_INNER_GAS,
  });
}
