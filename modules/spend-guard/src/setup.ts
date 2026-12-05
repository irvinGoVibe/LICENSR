import {
  ALL_ERROR_ABI,
  ENGINE_BLOX_EVENTS_ABI,
  GuardConfigActionType,
  RoleConfigActionType,
  assertInnerSuccess,
  encodeAddFunctionToRole,
  encodeAddTargetToWhitelist,
  encodeAddWallet,
  encodeCreateRole,
  encodeRegisterFunction,
  explainError,
  guardConfigBatchExecutionParams,
  roleConfigBatchExecutionParams,
  type GuardConfigAction,
  type MetaTransaction,
  type RoleConfigAction,
} from '@bloxchain/sdk';
import { basicFactoryAbi } from '@bloxchain/sdk/abi';
import {
  encodeAbiParameters,
  erc20Abi,
  getAddress,
  isAddress,
  isAddressEqual,
  zeroAddress,
  type Address,
  type Hex,
  type TransactionReceipt,
} from 'viem';
import { spendGuardAbi } from './abi.js';
import { accountAddressFor, applicationSalt, factoryClient, ownershipProblem, readAccount, validApplicationId } from './account.js';
import { applicationHistory, BroadcasterHistoryError, chunked, mintBlock, previousAgent, waitForExactReceipt, relaySnapshot, sendOnSnapshot, snapshot, type RelaySnapshot } from './chain.js';
import {
  AGENT_ROLE_NAME,
  EXECUTE_RA,
  OPERATION_NAME,
  OPERATION_TYPE,
  ROLE,
  SELECTOR,
  SIGNATURE,
  SIGN_RA,
  TIME_LOCK_SEC,
  TX_STATUS,
  bitmap,
} from './constants.js';
import { addressUrl, txUrl, type SpendContext } from './context.js';
import { agentInstruction } from './instruction.js';
import { batchGas, estimateHandler, gasWithInner, handlerCall, sendHandler, signMetaTx, type Handler } from './metatx.js';

export interface SetupParams {
  applicationId: string;
  /** Agent wallet: gets AGENT_SPENDER (sign request-and-approve for SpendGuard.pay only). */
  agentAddress: string;
  payees: string[];
  /** USDC base units (6 decimals). */
  perPaymentLimit: bigint;
  /** USDC base units for the whole application; `fund` moves exactly this amount once. */
  budget: bigint;
}

export type SetupStep = 'create-account' | 'guard-config' | 'role-config' | 'spend-guard-configure' | 'usdc-approve' | 'owner-allowance' | 'fund';

export interface SetupTx {
  step: SetupStep;
  txHash: Hex;
  url: string;
  /** True when this call sent it; false when it was already on chain. */
  sentNow: boolean;
}

export interface SetupResult {
  applicationId: string;
  network: { name: string; chainId: number; catalog: string };
  accountAddress: Address;
  accountUrl: string;
  spendGuardAddress: Address;
  usdcAddress: Address;
  recoveryAddress: Address;
  agent: { address: Address; role: string; roleHash: Hex; allowed: string };
  rules: { payees: Address[]; perPaymentLimit: string; budget: string; spent: string };
  /** Text for the agent: where and how to sign payments. */
  instruction: string;
  /** Setup transactions of this application read from the chain (mint → fund); `sentNow` marks this call's. */
  transactions: SetupTx[];
  /** Steps that were already on chain before this call. */
  alreadyDone: SetupStep[];
}

export class SetupError extends Error {
  constructor(
    readonly code: 'invalid_params' | 'config' | 'conflict' | 'inner_failed',
    message: string,
  ) {
    super(message);
  }
}

const bad = (m: string) => new SetupError('invalid_params', m);
const conflict = (m: string) => new SetupError('conflict', m);

function validate(ctx: SpendContext, p: SetupParams) {
  if (!validApplicationId(p.applicationId)) throw bad('applicationId must be a non-empty string up to 200 chars');
  if (typeof p.agentAddress !== 'string' || !isAddress(p.agentAddress, { strict: false }) || isAddressEqual(p.agentAddress, zeroAddress))
    throw bad('agentAddress must be a non-zero 0x address');
  const agent = getAddress(p.agentAddress);
  for (const sys of [ctx.licensr, ctx.broadcaster.address, ctx.recovery])
    if (isAddressEqual(agent, sys)) throw bad('agentAddress must not be a Licensr owner, broadcaster or recovery key');
  if (!Array.isArray(p.payees) || p.payees.length === 0) throw bad('payees must be a non-empty array');
  const payees = p.payees.map((x) => {
    if (typeof x !== 'string' || !isAddress(x, { strict: false }) || isAddressEqual(x, zeroAddress)) throw bad('each payee must be a non-zero 0x address');
    return getAddress(x);
  });
  if (new Set(payees).size !== payees.length) throw bad('payees must be unique');
  for (const [k, v] of [['perPaymentLimit', p.perPaymentLimit], ['budget', p.budget]] as const)
    if (typeof v !== 'bigint' || v <= 0n) throw bad(`${k} must be a positive bigint of USDC base units`);
  return { agent, payees };
}

/** Owner, recovery and broadcaster are separate keys; setup refuses a context that merges them. */
function checkKeys(ctx: SpendContext) {
  if (!ctx.owner) throw new SetupError('config', 'setup needs the Licensr key (licensrKey)');
  if (isAddressEqual(ctx.recovery, ctx.licensr) || isAddressEqual(ctx.recovery, ctx.broadcaster.address))
    throw new SetupError('config', 'recoveryAddress (SPEND_RECOVERY_ADDRESS) must be separate from the Licensr owner and the broadcaster');
  return ctx.owner;
}

/**
 * setup(params) — prepares the environment of one application (STORY-0003 module contract).
 *
 * Every call reads the chain and sends only what is missing; any state that differs from the exact
 * expected configuration (identity, roles, permission bitmaps, handlers, whitelist, rules, payees) is a
 * `conflict` and nothing more is sent. Money moves last: after a full verification, the Licensr owner
 * approves SpendGuard for exactly the budget and calls `SpendGuard.fund`, which succeeds once per
 * Account on chain (`AlreadyFunded` afterwards) — so retries, concurrent instances and uncertain
 * results never fund twice. Hashes of steps done earlier are read back from the chain.
 */
export async function setup(ctx: SpendContext, params: SetupParams): Promise<SetupResult> {
  const owner = checkKeys(ctx);
  const { agent, payees } = validate(ctx, params);
  const account = accountAddressFor(ctx, params.applicationId);
  if (payees.some((x) => isAddressEqual(x, account))) throw bad('a payee cannot be the Account itself');

  return ctx.lock(`setup:${account}`, async () => {
    const client = ctx.publicClient;
    const sentNow = new Set<Hex>();
    const confirm = async (hash: Hex): Promise<TransactionReceipt> => {
      sentNow.add(hash);
      const r = await waitForExactReceipt(ctx, hash, ctx.confirmations);
      if (r.status !== 'success') throw new SetupError('inner_failed', `transaction ${hash} reverted`);
      return r;
    };
    const asLicensr = <T>(fn: () => Promise<T>) => ctx.lock(`sender:${ctx.licensr}`, fn);
    const ownerWrite = (address: Address, abi: readonly unknown[], functionName: string, args: readonly unknown[]) =>
      asLicensr(async () => {
        const { request } = await client.simulateContract({ address, abi, functionName, args, account: owner.account } as never);
        return owner.wallet.writeContract({ ...(request as object), chain: ctx.chain } as never) as Promise<Hex>;
      });

    // 0. SpendGuard must be ours.
    const [guardOwner, guardToken] = await Promise.all([
      client.readContract({ address: ctx.spendGuard, abi: spendGuardAbi, functionName: 'licensrOwner' }),
      client.readContract({ address: ctx.spendGuard, abi: spendGuardAbi, functionName: 'usdc' }),
    ]);
    if (!isAddressEqual(guardOwner, ctx.licensr)) throw new SetupError('config', `SpendGuard ${ctx.spendGuard} is not owned by Licensr`);
    if (!isAddressEqual(guardToken, ctx.usdc)) throw new SetupError('config', `SpendGuard ${ctx.spendGuard} moves ${guardToken}, not USDC ${ctx.usdc}`);

    // 1. Account: deterministic per application; only the Licensr key can mint that address.
    const factory = factoryClient(ctx, true);
    if (!(await factory.isClone(account))) {
      try {
        const res = await asLicensr(async () =>
          (await factory.isClone(account))
            ? null
            : factory.cloneBloxDeterministic(
                {
                  initialOwner: ctx.licensr,
                  broadcaster: ctx.broadcaster.address,
                  recovery: ctx.recovery,
                  timeLockPeriodSec: TIME_LOCK_SEC,
                  index: 0n,
                  salt: applicationSalt(params.applicationId),
                },
                { from: ctx.licensr },
              ),
        );
        if (res) {
          const minted = factory.cloneAddressFromReceipt(await confirm(res.hash));
          if (!minted || !isAddressEqual(minted, account)) throw new SetupError('inner_failed', `factory minted ${minted}, expected ${account}`);
        }
      } catch (e) {
        if (!(await factory.isClone(account))) throw e; // otherwise another instance minted it
      }
    }
    await checkIdentity(ctx, account, params.applicationId);

    // 2. Account configuration: add what is missing, refuse anything unexpected.
    const signer = { address: ctx.licensr, key: owner.key };
    const ownerBatch = async (handler: Handler, selector: Hex, batch: Hex, operationType: Hex, snap: RelaySnapshot) => {
      const meta = await signMetaTx(client, ctx.chain, account, handlerSelectorOf(handler), { target: account, selector, params: batch, operationType, gasLimit: 0n }, signer);
      await sendMeta(ctx, account, handler, meta, 0n, confirm, snap);
    };
    for (let round = 0; ; round++) {
      const snap = await relaySnapshot(ctx);
      const cfg = await readAccountConfig(ctx, account, snap.number);
      const first = await previousAgent(ctx, account, snap.number);
      const funded = await client.readContract({ address: ctx.spendGuard, abi: spendGuardAbi, functionName: 'funded', args: [account], blockNumber: snap.number });
      if ((first && (!isAddressEqual(first, agent) || !cfg.agentWallets.some(w => isAddressEqual(w, first)))) || (funded && !first))
        throw conflict('initial agent assignment has changed or was revoked');
      const plan = planAccount(ctx, cfg, agent);
      if (plan.problems.length) throw conflict(`Account ${account} differs from the expected configuration: ${plan.problems.join('; ')}`);
      if (!plan.guard.length && !plan.roles.length) break;
      if (funded) throw conflict('funded Account has missing grants or targets');
      if (round >= 4) throw new SetupError('inner_failed', `Account ${account} configuration did not converge`);
      try {
        if (plan.guard.length)
          await ownerBatch('guardConfigBatchRequestAndApprove', SELECTOR.guardConfigExecute, guardConfigBatchExecutionParams(client, zeroAddress, plan.guard), OPERATION_TYPE.guardConfigBatch, snap);
        else
          await ownerBatch('roleConfigBatchRequestAndApprove', SELECTOR.roleConfigExecute, roleConfigBatchExecutionParams(client, zeroAddress, plan.roles), OPERATION_TYPE.roleConfigBatch, snap);
      } catch (e) {
        if (round >= 3) throw e; // a concurrent instance may have applied the same batch: re-read and re-plan
      }
    }

    // 3. Rules in SpendGuard (configure works once per Account), verified against the Configured event.
    const readRules = (blockNumber?: bigint) => client.readContract({ address: ctx.spendGuard, abi: spendGuardAbi, functionName: 'rules', args: [account], blockNumber });
    if (!(await readRules())[0]) {
      try {
        await confirm(await ownerWrite(ctx.spendGuard, spendGuardAbi, 'configure', [account, payees, params.perPaymentLimit, params.budget]));
      } catch (e) {
        if (!(await readRules())[0]) throw e;
      }
    }
    const verifyRules = async () => {
      const [configured, limit, budget, spent] = await readRules();
      if (!configured || limit !== params.perPaymentLimit || budget !== params.budget)
        throw conflict(`application ${params.applicationId} is configured with other rules`);
      const history = await readHistory(ctx, account);
      if (history.configured.length !== 1) throw conflict(`expected one Configured event for ${account}, found ${history.configured.length}`);
      const onChain = history.configured[0]!.payees;
      if (onChain.length !== payees.length || payees.some((x) => !onChain.some((y) => isAddressEqual(x, y))))
        throw conflict(`application ${params.applicationId} is configured with other payees`);
      return spent;
    };
    let spent = await verifyRules();

    // 4. Allowance of the Account for SpendGuard: what is left of the budget (an owner-signed Account record).
    const requiredApproval = async (blockNumber: bigint) => {
      const [rules, allowance] = await Promise.all([
        readRules(blockNumber),
        client.readContract({ address: ctx.usdc, abi: erc20Abi, functionName: 'allowance', args: [account, ctx.spendGuard], blockNumber }),
      ]);
      const remaining = rules[2] - rules[3];
      return allowance < remaining ? remaining : 0n;
    };
    const approvalSnapshot = await relaySnapshot(ctx);
    const left = await requiredApproval(approvalSnapshot.number);
    if (left > 0n) {
      const meta = await signMetaTx(
        client,
        ctx.chain,
        account,
        SELECTOR.requestAndApproveExecution,
        {
          target: ctx.usdc,
          selector: SELECTOR.approve,
          params: encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [ctx.spendGuard, left]),
          operationType: OPERATION_TYPE.approve,
          gasLimit: 100_000n,
        },
        signer,
      );
      // Keep the allowance read and the broadcaster nonce on the same block. A second setup
      // cannot resend an obsolete approval at the next nonce after the first one is mined.
      try {
        await sendMeta(ctx, account, 'requestAndApproveExecution', meta, 100_000n, confirm, approvalSnapshot);
      } catch (e) {
        if ((await requiredApproval((await snapshot(ctx)).number)) !== 0n) throw e;
      }
    }

    // 5. Funding, once: verify everything again right before money moves, then approve exactly the budget and fund.
    const isFunded = () => client.readContract({ address: ctx.spendGuard, abi: spendGuardAbi, functionName: 'funded', args: [account] });
    if (!(await isFunded())) {
      await checkIdentity(ctx, account, params.applicationId);
      const plan = planAccount(ctx, await readAccountConfig(ctx, account), agent);
      if (plan.problems.length || plan.guard.length || plan.roles.length)
        throw conflict(`Account ${account} changed before funding: ${plan.problems.join('; ') || 'missing grants'}`);
      spent = await verifyRules();
      await ctx.lock(`fund:${ctx.licensr}`, async () => {
        if (await isFunded()) return;
        const ownerAllowance = await client.readContract({ address: ctx.usdc, abi: erc20Abi, functionName: 'allowance', args: [ctx.licensr, ctx.spendGuard] });
        if (ownerAllowance !== params.budget) await confirm(await ownerWrite(ctx.usdc, erc20Abi, 'approve', [ctx.spendGuard, params.budget]));
        try {
          await confirm(await ownerWrite(ctx.spendGuard, spendGuardAbi, 'fund', [account]));
        } catch (e) {
          // AlreadyFunded, a lost receipt or a concurrent instance: the chain decides.
          if (!(await isFunded())) throw new SetupError('inner_failed', `fund(${account}) failed: ${explainError(e, { abi: [...spendGuardAbi] }).message}`);
        }
      });
    }

    const history = await readHistory(ctx, account);
    const transactions = history.steps.map((s) => ({ step: s.step, txHash: s.txHash, url: txUrl(ctx, s.txHash), sentNow: sentNow.has(s.txHash) }));
    const result: SetupResult = {
      applicationId: params.applicationId,
      network: { name: ctx.network.network, chainId: ctx.chain.id, catalog: ctx.network.catalog ?? '' },
      accountAddress: account,
      accountUrl: addressUrl(ctx, account),
      spendGuardAddress: ctx.spendGuard,
      usdcAddress: ctx.usdc,
      recoveryAddress: ctx.recovery,
      agent: {
        address: agent,
        role: AGENT_ROLE_NAME,
        roleHash: ROLE.agent,
        allowed: `sign requestAndApproveExecution for ${SIGNATURE.pay} on SpendGuard only`,
      },
      rules: { payees, perPaymentLimit: String(params.perPaymentLimit), budget: String(params.budget), spent: String(spent) },
      instruction: '',
      transactions,
      alreadyDone: [...new Set(transactions.filter((t) => !t.sentNow).map((t) => t.step))].filter(
        (step) => !transactions.some((t) => t.step === step && t.sentNow),
      ),
    };
    result.instruction = agentInstruction(result);
    return result;
  });
}

/** Account identity: owner Licensr, the module broadcaster only, the configured recovery, all separate. */
async function checkIdentity(ctx: SpendContext, account: Address, applicationId: string) {
  const at = await snapshot(ctx);
  await applicationHistory(ctx, account, applicationId, at.number).catch(error => {
    if (error instanceof BroadcasterHistoryError) throw conflict(error.message);
    throw error;
  });
  const problem = await ownershipProblem(ctx, account, at.number);
  if (problem) throw conflict(`Account ${account} is not ours (${problem})`);
  const recovery = (await readAccount(ctx, account, 'getRecovery', [], at.number)) as Address;
  if (!isAddressEqual(recovery, ctx.recovery)) throw conflict(`Account ${account} has recovery ${recovery}, expected ${ctx.recovery}`);
}

interface Grant {
  bitmap: number;
  handlers: string[];
}
export interface AccountConfig {
  roles: string[];
  agentWallets: Address[];
  functions: Set<string>;
  operationTypes: Map<string, string>;
  perms: Map<string, Map<string, Grant>>;
  whitelist: Map<string, Address[]>;
}

/** Reads the parts of the Account configuration the module manages (latest state). */
export async function readAccountConfig(ctx: SpendContext, account: Address, blockNumber?: bigint): Promise<AccountConfig> {
  const read = (fn: string, args: readonly unknown[] = []) => readAccount(ctx, account, fn, args, blockNumber);
  const roles = ((await read('getSupportedRoles')) as Hex[]).map((r) => r.toLowerCase());
  const functions = new Set(((await read('getSupportedFunctions')) as Hex[]).map((s) => s.toLowerCase()));
  const perms = new Map<string, Map<string, Grant>>();
  for (const role of roles) {
    const list = (await read('getActiveRolePermissions', [role])) as Array<{ functionSelector: Hex; grantedActionsBitmap: number; handlerForSelectors: readonly Hex[] }>;
    perms.set(
      role,
      new Map(list.map((p) => [p.functionSelector.toLowerCase(), { bitmap: Number(p.grantedActionsBitmap), handlers: p.handlerForSelectors.map((h) => h.toLowerCase()) }])),
    );
  }
  const whitelist = new Map<string, Address[]>();
  const operationTypes = new Map<string, string>();
  for (const sel of [SELECTOR.pay, SELECTOR.approve, SELECTOR.transfer])
    if (functions.has(sel)) {
      whitelist.set(sel, (await read('getFunctionWhitelistTargets', [sel])) as Address[]);
      operationTypes.set(sel, ((await read('getFunctionSchema', [sel])) as { operationType: Hex }).operationType.toLowerCase());
    }
  const agentWallets = roles.includes(ROLE.agent) ? ((await read('getAuthorizedWallets', [ROLE.agent])) as Address[]) : [];
  return { roles, agentWallets, functions, operationTypes, perms, whitelist };
}

/** Exact grants the module needs (role → selector → action); the handler for a selector is the selector itself. */
const EXPECTED: Record<string, Record<string, number>> = {
  [ROLE.agent]: { [SELECTOR.pay]: SIGN_RA, [SELECTOR.requestAndApproveExecution]: SIGN_RA },
  [ROLE.broadcaster]: { [SELECTOR.pay]: EXECUTE_RA, [SELECTOR.approve]: EXECUTE_RA },
  [ROLE.owner]: { [SELECTOR.approve]: SIGN_RA },
  [ROLE.recovery]: {},
};
const MANAGED = new Set<string>([SELECTOR.pay, SELECTOR.approve, SELECTOR.transfer]);

/**
 * Compares the Account with the exact configuration: what is missing (to add) and what is unexpected
 * (a problem). Unexpected: other roles, other agent wallets, any grant on pay/approve/transfer (or any
 * agent grant) outside EXPECTED, other bitmaps or handlers, other whitelist targets or schemas.
 */
export function planAccount(ctx: SpendContext, cfg: AccountConfig, agent: Address) {
  const problems: string[] = [];
  const guard: GuardConfigAction[] = [];
  const roles: RoleConfigAction[] = [];
  const client = ctx.publicClient;

  for (const role of cfg.roles) if (!(role in EXPECTED)) problems.push(`unexpected role ${role}`);
  if (cfg.agentWallets.length > 1 || cfg.agentWallets.some((w) => !isAddressEqual(w, agent))) problems.push('AGENT_SPENDER is bound to another wallet');
  for (const [sel, target, opType] of [
    [SELECTOR.pay, ctx.spendGuard, OPERATION_TYPE.pay],
    [SELECTOR.approve, ctx.usdc, OPERATION_TYPE.approve],
  ] as const) {
    if ((cfg.whitelist.get(sel) ?? []).some((t) => !isAddressEqual(t, target))) problems.push(`whitelist of ${sel} has other targets`);
    if (cfg.functions.has(sel) && cfg.operationTypes.get(sel) !== opType) problems.push(`schema of ${sel} has another operation type`);
  }
  if ((cfg.whitelist.get(SELECTOR.transfer) ?? []).length) problems.push('transfer has whitelisted targets');
  for (const [role, grants] of cfg.perms)
    for (const [sel, g] of grants) {
      if (role !== ROLE.agent && !MANAGED.has(sel)) continue;
      const action = EXPECTED[role]?.[sel];
      if (action === undefined) problems.push(`unexpected grant ${sel} on role ${role}`);
      else if (g.bitmap !== bitmap(action) || g.handlers.length !== 1 || g.handlers[0] !== sel) problems.push(`grant ${sel} on role ${role} has another bitmap or handler`);
    }
  if (problems.length) return { problems, guard, roles };

  if (!cfg.functions.has(SELECTOR.pay))
    guard.push({ actionType: GuardConfigActionType.REGISTER_FUNCTION, data: encodeRegisterFunction(client, zeroAddress, SIGNATURE.pay, OPERATION_NAME.pay, [SIGN_RA, EXECUTE_RA]) });
  if (!cfg.functions.has(SELECTOR.approve))
    guard.push({ actionType: GuardConfigActionType.REGISTER_FUNCTION, data: encodeRegisterFunction(client, zeroAddress, SIGNATURE.approve, OPERATION_NAME.approve, [SIGN_RA, EXECUTE_RA]) });
  if (!(cfg.whitelist.get(SELECTOR.pay) ?? []).length)
    guard.push({ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(client, zeroAddress, SELECTOR.pay, ctx.spendGuard) });
  if (!(cfg.whitelist.get(SELECTOR.approve) ?? []).length)
    guard.push({ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(client, zeroAddress, SELECTOR.approve, ctx.usdc) });

  if (!cfg.roles.includes(ROLE.agent))
    roles.push({ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(client, zeroAddress, AGENT_ROLE_NAME, 1n) });
  if (!cfg.agentWallets.length) roles.push({ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(client, zeroAddress, ROLE.agent, agent) });
  for (const [role, grants] of Object.entries(EXPECTED))
    for (const [sel, action] of Object.entries(grants))
      if (!cfg.perms.get(role)?.has(sel))
        roles.push({
          actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
          data: encodeAddFunctionToRole(client, zeroAddress, role as Hex, {
            functionSelector: sel as Hex,
            grantedActionsBitmap: bitmap(action),
            handlerForSelectors: [sel as Hex],
          }),
        });
  return { problems, guard, roles };
}

interface History {
  steps: Array<{ step: SetupStep; txHash: Hex; block: bigint; index: number }>;
  configured: Array<{ payees: readonly Address[] }>;
}

/** Setup transactions of one Account read from the chain: mint, config records, Configured, owner approval, Funded. */
async function readHistory(ctx: SpendContext, account: Address): Promise<History> {
  const client = ctx.publicClient;
  const snap = await snapshot(ctx);
  const from = await mintBlock(ctx, account, snap.number);
  const steps: History['steps'] = [];
  const add = (step: SetupStep, l: { transactionHash: Hex; blockNumber: bigint; logIndex: number }) =>
    steps.push({ step, txHash: l.transactionHash, block: l.blockNumber, index: l.logIndex });

  for (const l of await client.getContractEvents({ address: ctx.factory, abi: basicFactoryAbi, eventName: 'BloxCloned', args: { clone: account }, fromBlock: from, toBlock: from }))
    add('create-account', l);
  const records = await chunked(ctx, from, snap.number, (a, b) =>
    client.getContractEvents({ address: account, abi: ENGINE_BLOX_EVENTS_ABI, eventName: 'TransactionEvent', fromBlock: a, toBlock: b }),
  );
  const stepOf: Record<string, SetupStep> = {
    [SELECTOR.guardConfigExecute]: 'guard-config',
    [SELECTOR.roleConfigExecute]: 'role-config',
    [SELECTOR.approve]: 'usdc-approve',
  };
  for (const l of records) {
    const a = l.args as { functionHash: Hex; status: number };
    const step = stepOf[a.functionHash.toLowerCase()];
    if (step && Number(a.status) === TX_STATUS.COMPLETED && !l.removed) add(step, l);
  }
  const configured = await chunked(ctx, from, snap.number, (a, b) =>
    client.getContractEvents({ address: ctx.spendGuard, abi: spendGuardAbi, eventName: 'Configured', args: { account }, fromBlock: a, toBlock: b }),
  );
  for (const l of configured) add('spend-guard-configure', l);
  const funded = await chunked(ctx, from, snap.number, (a, b) =>
    client.getContractEvents({ address: ctx.spendGuard, abi: spendGuardAbi, eventName: 'Funded', args: { account }, fromBlock: a, toBlock: b }),
  );
  for (const l of funded) add('fund', l);
  const fundLog = funded[0];
  if (fundLog) {
    // The owner approval this funding consumed: the last Licensr → SpendGuard approval before Funded.
    const approvals = await chunked(ctx, from, fundLog.blockNumber, (a, b) =>
      client.getContractEvents({ address: ctx.usdc, abi: erc20Abi, eventName: 'Approval', args: { owner: ctx.licensr, spender: ctx.spendGuard }, fromBlock: a, toBlock: b }),
    );
    const before = approvals.filter((l) => l.blockNumber < fundLog.blockNumber || (l.blockNumber === fundLog.blockNumber && l.logIndex < fundLog.logIndex));
    const last = before[before.length - 1];
    if (last) add('owner-allowance', last);
  }
  steps.sort((a, b) => (a.block === b.block ? a.index - b.index : a.block < b.block ? -1 : 1));
  return { steps, configured: configured.map((l) => ({ payees: (l.args as { payees: readonly Address[] }).payees })) };
}

const handlerSelectorOf = (h: Handler): Hex =>
  h === 'requestAndApproveExecution'
    ? SELECTOR.requestAndApproveExecution
    : h === 'guardConfigBatchRequestAndApprove'
      ? SELECTOR.guardConfigMeta
      : SELECTOR.roleConfigMeta;

/** Owner-signed meta-tx sent by the broadcaster; the outer receipt is not enough, the inner record must be COMPLETED. */
async function sendMeta(
  ctx: SpendContext,
  account: Address,
  handler: Handler,
  meta: MetaTransaction,
  innerGas: bigint,
  confirm: (h: Hex) => Promise<TransactionReceipt>,
  snap?: RelaySnapshot,
): Promise<Hex> {
  const estimate = await estimateHandler(ctx, account, handler, meta, snap);
  const gas = innerGas === 0n ? batchGas(estimate) : gasWithInner(estimate, innerGas);
  const hash = snap
    ? await sendOnSnapshot(ctx, snap, account, handlerCall(handler, meta), gas)
    : await sendHandler(ctx, account, handler, meta, gas);
  const receipt = await confirm(hash);
  try {
    assertInnerSuccess(receipt, { address: account, abi: ALL_ERROR_ABI });
  } catch (e) {
    throw new SetupError('inner_failed', `${handler} ${hash}: ${(e as Error).message}`);
  }
  return hash;
}
