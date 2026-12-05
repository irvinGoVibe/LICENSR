import {
  GUARD_CONTROLLER_FUNCTION_SELECTORS as GC,
  GUARD_CONTROLLER_OPERATION_TYPES,
  RUNTIME_RBAC_FUNCTION_SELECTORS as RBAC,
  RUNTIME_RBAC_OPERATION_TYPES,
  TxAction,
} from '@bloxchain/sdk';
import { keccak256, toBytes, toFunctionSelector, type Address, type Hex } from 'viem';

// STORY-0003 — internal/wiki/stories/story-0003-spend-guard-module.md

/** Official Bloxchain catalog the module mints from (official-deployed-addresses.json of @bloxchain/contracts). */
export const OFFICIAL_CATALOG_ID = 'createx-v1.1.0';

/** USDC by chain id. Base mainnet: Circle USDC, 6 decimals (checked read-only: symbol USDC, decimals 6). */
export const USDC_BY_CHAIN: Record<number, Address> = {
  8453: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
};
export const USDC_DECIMALS = 6;

/** Role hashes are keccak256(roleName), as EngineBlox.createRole computes them. */
export const roleHash = (name: string): Hex => keccak256(toBytes(name));
export const AGENT_ROLE_NAME = 'AGENT_SPENDER';
export const ROLE = {
  owner: roleHash('OWNER_ROLE'),
  broadcaster: roleHash('BROADCASTER_ROLE'),
  recovery: roleHash('RECOVERY_ROLE'),
  agent: roleHash(AGENT_ROLE_NAME),
} as const;

export const SIGNATURE = {
  pay: 'pay(address,uint256)',
  approve: 'approve(address,uint256)',
  transfer: 'transfer(address,uint256)',
} as const;

/** Operation names of the functions the module registers on each Account (operationType = keccak256(name)). */
export const OPERATION_NAME = { pay: 'SPEND_GUARD_PAY', approve: 'USDC_APPROVE', transfer: 'ERC20_TRANSFER' } as const;
export const OPERATION_TYPE = {
  pay: keccak256(toBytes(OPERATION_NAME.pay)),
  approve: keccak256(toBytes(OPERATION_NAME.approve)),
  /** Pre-registered ERC20 transfer schema of every Account; no role of ours holds it. */
  transfer: keccak256(toBytes(OPERATION_NAME.transfer)),
  roleConfigBatch: RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH as Hex,
  guardConfigBatch: GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH as Hex,
} as const;

export const SELECTOR = {
  pay: toFunctionSelector(SIGNATURE.pay),
  approve: toFunctionSelector(SIGNATURE.approve),
  transfer: toFunctionSelector(SIGNATURE.transfer),
  requestAndApproveExecution: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR as Hex,
  guardConfigMeta: GC.GUARD_CONFIG_BATCH_META_SELECTOR as Hex,
  guardConfigExecute: GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR as Hex,
  roleConfigMeta: RBAC.ROLE_CONFIG_BATCH_META_SELECTOR as Hex,
  roleConfigExecute: RBAC.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR as Hex,
} as const;

export const SIGN_RA = TxAction.SIGN_META_REQUEST_AND_APPROVE;
export const EXECUTE_RA = TxAction.EXECUTE_META_REQUEST_AND_APPROVE;
export const bitmap = (...actions: number[]) => actions.reduce((m, a) => m | (1 << a), 0);

/** BasicAccount timelock bounds are 1–90 days; the module only uses meta request-and-approve, so the minimum. */
export const TIME_LOCK_SEC = 86_400n;
/** Gas the Account forwards to the target inside a record (TxParams.gasLimit). Part of the canonical agent call. */
export const PAY_INNER_GAS = 200_000n;
/**
 * Fixed outer gas limits of relayed calls. Fixed (not estimated) so that one intent on one snapshot
 * always signs the same raw transaction. A pay is relayed only when its estimate fits the limit.
 */
export const PAY_OUTER_GAS = 1_000_000n;
/** The direct-transfer probe reverts `NoPermission` early in the Account (~61k gas on a Base fork). */
export const PROBE_OUTER_GAS = 300_000n;
/** Fixed priority fee of broadcaster transactions (wei). maxFee = 2·baseFee(snapshot) + tip. */
export const PRIORITY_FEE_WEI = 1_000_000n;
/** Longest deadline the relay accepts: meta-transactions are short-lived requests. */
export const MAX_META_TTL_SEC = 3_600n;
/** Deadline margin: a meta-tx must stay valid while it is relayed and mined. */
export const DEADLINE_MARGIN_SEC = 30n;
/** Default cap of relayed SpendGuard.pay records per application (sponsored gas). */
export const DEFAULT_MAX_PAY_ATTEMPTS = 50;

/** Terminal record statuses of EngineBlox.TxStatus. */
export const TX_STATUS = { COMPLETED: 5, FAILED: 6 } as const;

/** SpendGuard errors → requirement of the spending methodology (NOTE-0003). */
export const REQUIREMENT_BY_ERROR: Record<string, 1 | 2 | 3> = {
  PayeeNotAllowed: 1,
  OverPaymentLimit: 2,
  OverBudget: 3,
};
