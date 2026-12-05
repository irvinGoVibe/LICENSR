import { formatUnits } from 'viem';
import { MAX_META_TTL_SEC, OPERATION_NAME, PAY_INNER_GAS, SELECTOR, SIGNATURE, USDC_DECIMALS } from './constants.js';
import type { SetupResult } from './setup.js';

const usdc = (units: string) => `${formatUnits(BigInt(units), USDC_DECIMALS)} USDC (${units} units)`;

/** Instruction text the pipeline hands to the agent after `setup`. */
export function agentInstruction(r: Omit<SetupResult, 'instruction'>): string {
  return [
    `You can pay for services from a governed Bloxchain Account on ${r.network.name} (chain id ${r.network.chainId}).`,
    `Account: ${r.accountAddress}. Your wallet ${r.agent.address} holds the role ${r.agent.role}.`,
    `To pay, sign a request-and-approve meta-transaction for the Account with your wallet key:`,
    `- handler: requestAndApproveExecution (${SELECTOR.requestAndApproveExecution}), action SIGN_META_REQUEST_AND_APPROVE`,
    `- target: SpendGuard ${r.spendGuardAddress}, function ${SIGNATURE.pay}, params abi.encode(payee, amount in USDC units, 6 decimals)`,
    `- operationType keccak256("${OPERATION_NAME.pay}"), gasLimit ${PAY_INNER_GAS}, value 0, requester = your wallet, maxGasPrice 0, deadline within ${MAX_META_TTL_SEC}s`,
    `- use MetaTransactionSigner from @bloxchain/sdk (raw EIP-712 digest from the Account, no personal_sign prefix);`,
    `  the module helper signPayment() does exactly this.`,
    `Send {"applicationId": "${r.applicationId}", "metaTx": <canonical JSON, toWire()>} to POST /modules/spend/submit. Licensr only relays it;`,
    `the Account and SpendGuard decide on chain and the answer is "completed" or "rejected" with a reason and txHash.`,
    `Rules of this application: payees ${r.rules.payees.join(', ')}; at most ${usdc(r.rules.perPaymentLimit)} per payment;`,
    `budget ${usdc(r.rules.budget)} in total (already spent ${usdc(r.rules.spent)}).`,
    `Every attempt, allowed or rejected, stays in the Account history and becomes evidence of your assessment.`,
  ].join('\n');
}
