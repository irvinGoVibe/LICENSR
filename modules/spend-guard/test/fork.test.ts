// Integration on a LOCAL Anvil fork of Base mainnet (real factory, Account, USDC; SpendGuard from contracts/).
// Skipped unless SPEND_FORK_ENV points to the env file printed by scripts/fork-prepare.ts:
//
//   SPEND_FORK_ENV=.env.fork npm test
//
// Refuses to run against anything that is not Anvil, so it never spends real funds.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import {
  ALL_ERROR_ABI,
  ENGINE_BLOX_EVENTS_ABI,
  GuardConfigActionType,
  RoleConfigActionType,
  assertInnerSuccess,
  encodeAddFunctionToRole,
  encodeAddTargetToWhitelist,
  encodeRevokeWallet,
  encodeAddWallet,
  guardConfigBatchExecutionParams,
  roleConfigBatchExecutionParams,
  txIdFromReceipt,
} from '@bloxchain/sdk';
import { basicAccountAbi } from '@bloxchain/sdk/abi';
import { MethodNotFoundRpcError, encodeAbiParameters, erc20Abi, getAddress, keccak256, parseEther, toBytes, toFunctionSelector, toHex, zeroAddress, type Address, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { spendGuardAbi } from '../src/abi.js';
import { metaDigest, relaySnapshot, sendOnSnapshot } from '../src/chain.js';
import { bitmap, EXECUTE_RA, OPERATION_TYPE, PAY_OUTER_GAS, ROLE, SELECTOR, SIGN_RA } from '../src/constants.js';
import { handlerCall, sendHandler, signMetaTx, type Handler } from '../src/metatx.js';
import {
  fromWire,
  accountAddressFor,
  collect,
  createSpendContext,
  setup,
  SetupError,
  signDirectTransfer,
  signPayment,
  spendConfigFromEnv,
  submit,
  SubmitError,
  type SetupParams,
  type SetupResult,
  type SpendConfig,
  type SpendContext,
  type SubmitResult,
  type WireMetaTransaction,
} from '../src/index.js';

const envFile = process.env.SPEND_FORK_ENV;
const env = envFile ? (parseEnv(readFileSync(envFile, 'utf8')) as NodeJS.ProcessEnv) : undefined;

const ALL_STEPS = ['create-account', 'guard-config', 'role-config', 'spend-guard-configure', 'usdc-approve', 'owner-allowance', 'fund'];

describe.skipIf(!env)('Base mainnet fork (local Anvil)', { timeout: 300_000 }, () => {
  let cfg: SpendConfig;
  let ctx: SpendContext;
  let ctxB: SpendContext; // a second instance of the service with the same keys
  let payee: Address;
  let s: SetupResult;
  let executed: { metaTx: WireMetaTransaction; hash: Hex };
  let startBlock: bigint; // logs are read from here: a fork forwards older ranges to the remote RPC
  const app = `fork-${Date.now()}`;
  const agentKey = generatePrivateKey();
  const agent = privateKeyToAccount(agentKey).address;
  const rules = { perPaymentLimit: 50_000n, budget: 200_000n };
  const params = (over: Partial<SetupParams> = {}): SetupParams => ({ applicationId: app, agentAddress: agent, payees: [payee], ...rules, ...over });

  const usdcBalance = (a: Address) => ctx.publicClient.readContract({ address: ctx.usdc, abi: erc20Abi, functionName: 'balanceOf', args: [a] });
  const sentByBroadcaster = () => ctx.publicClient.getTransactionCount({ address: ctx.broadcaster.address });
  const fundedEvents = (account: Address) =>
    ctx.publicClient.getContractEvents({ address: ctx.spendGuard, abi: spendGuardAbi, eventName: 'Funded', args: { account }, fromBlock: startBlock });
  const signer = (account: Address, key: Hex) => ({ client: ctx.publicClient, chain: ctx.chain, account, agentKey: key });
  const pay = (account: Address, amount: bigint, to: Address = payee, key: Hex = agentKey) =>
    signPayment({ ...signer(account, key), spendGuard: ctx.spendGuard, payee: to, amount });
  const probe = (account: Address) => signDirectTransfer({ ...signer(account, agentKey), usdc: ctx.usdc, to: payee, amount: 10_000n });
  const submitError = async (c: SpendContext, metaTx: unknown, applicationId = app) => {
    const e = await submit(c, { metaTx, applicationId }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(SubmitError);
    return e as SubmitError;
  };
  const setupError = async (c: SpendContext, p: SetupParams) => {
    const e = await setup(c, p).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(SetupError);
    return e as SetupError;
  };
  const dealUsdc = (to: Address, amount: bigint) =>
    ctx.publicClient.request({ method: 'anvil_dealERC20' as never, params: [to, ctx.usdc, toHex(amount)] as never });

  /** An owner-signed change of an Account (what a careless or compromised owner could do), relayed by the broadcaster. */
  async function ownerChange(account: Address, handler: Handler, handlerSelector: Hex, selector: Hex, p: Hex, operationType: Hex) {
    const meta = await signMetaTx(ctx.publicClient, ctx.chain, account, handlerSelector, { target: account, selector, params: p, operationType, gasLimit: 0n }, {
      address: ctx.licensr,
      key: ctx.owner!.key,
    });
    const hash = await sendHandler(ctx, account, handler, meta, 2_000_000n);
    assertInnerSuccess(await ctx.publicClient.waitForTransactionReceipt({ hash }), { address: account, abi: ALL_ERROR_ABI });
  }
  async function mineTogether(account: Address, calls: Hex[]) {
    const nonce = await sentByBroadcaster();
    const hashes: Hex[] = [];
    await ctx.publicClient.request({ method: 'evm_setAutomine' as never, params: [false] as never });
    try {
      for (const data of calls) hashes.push(await ctx.broadcasterWallet.sendTransaction({
        chain: ctx.chain, account: ctx.broadcaster, nonce: nonce + hashes.length, data, to: account, gas: 2_000_000n,
      }));
      await ctx.publicClient.request({ method: 'evm_mine' as never });
    } finally {
      await ctx.publicClient.request({ method: 'evm_setAutomine' as never, params: [true] as never });
    }
    return Promise.all(hashes.map(hash => ctx.publicClient.getTransactionReceipt({ hash })));
  }

  const signWalletRole = (account: Address, add: boolean) => signMetaTx(ctx.publicClient, ctx.chain, account, SELECTOR.roleConfigMeta, {
    target: account, selector: SELECTOR.roleConfigExecute, gasLimit: 0n, operationType: OPERATION_TYPE.roleConfigBatch,
    params: roleConfigBatchExecutionParams(ctx.publicClient, zeroAddress, [{
      actionType: add ? RoleConfigActionType.ADD_WALLET : RoleConfigActionType.REVOKE_WALLET,
      data: (add ? encodeAddWallet : encodeRevokeWallet)(ctx.publicClient, zeroAddress, ROLE.agent, agent),
    }]),
  }, { address: ctx.licensr, key: ctx.owner!.key });
  /** Widens the agent's rights: USDC.transfer whitelisted and granted (sign) to the agent and (execute) to the broadcaster. */
  async function grantAgentTransfer(account: Address) {
    await ownerChange(account, 'guardConfigBatchRequestAndApprove', SELECTOR.guardConfigMeta, SELECTOR.guardConfigExecute,
      guardConfigBatchExecutionParams(ctx.publicClient, zeroAddress, [
        { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(ctx.publicClient, zeroAddress, SELECTOR.transfer, ctx.usdc) },
      ]), OPERATION_TYPE.guardConfigBatch);
    const grant = (role: Hex, action: number) => ({
      actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
      data: encodeAddFunctionToRole(ctx.publicClient, zeroAddress, role, { functionSelector: SELECTOR.transfer, grantedActionsBitmap: bitmap(action), handlerForSelectors: [SELECTOR.transfer] }),
    });
    await ownerChange(account, 'roleConfigBatchRequestAndApprove', SELECTOR.roleConfigMeta, SELECTOR.roleConfigExecute,
      roleConfigBatchExecutionParams(ctx.publicClient, zeroAddress, [grant(ROLE.agent, SIGN_RA), grant(ROLE.broadcaster, EXECUTE_RA)]), OPERATION_TYPE.roleConfigBatch);
  }

  beforeAll(async () => {
    cfg = { ...spendConfigFromEnv(env), pollingInterval: 100, confirmations: 1 };
    ctx = createSpendContext(cfg);
    ctxB = createSpendContext(cfg);
    await ctx.publicClient.request({ method: 'anvil_nodeInfo' as never }); // throws on a real network
    payee = getAddress(env!.DEMO_PAYEE!);
    startBlock = await ctx.publicClient.getBlockNumber({ cacheTime: 0 });
    // Start from no Licensr → SpendGuard allowance left by earlier runs on this fork.
    const hash = await ctx.owner!.wallet.writeContract({ address: ctx.usdc, abi: erc20Abi, functionName: 'approve', args: [ctx.spendGuard, 0n], account: ctx.owner!.account, chain: ctx.chain });
    await ctx.publicClient.waitForTransactionReceipt({ hash });
  });

  it('two instances run setup at once: one Account, funded exactly once (ac-setup)', async () => {
    const licensrBefore = await usdcBalance(ctx.licensr);
    const results = await Promise.allSettled([setup(ctx, params()), setup(ctxB, params())]);
    expect(results.some((r) => r.status === 'fulfilled')).toBe(true);
    s = await setup(ctx, params()); // a retry completes whatever a lost race left
    expect(s.transactions.map((t) => t.step)).toEqual(ALL_STEPS);
    expect(await fundedEvents(s.accountAddress)).toHaveLength(1);
    expect(await usdcBalance(s.accountAddress)).toBe(rules.budget);
    expect(await usdcBalance(ctx.licensr)).toBe(licensrBefore - rules.budget);
    expect(s).toMatchObject({ network: { chainId: 8453, catalog: 'createx-v1.1.0' }, agent: { role: 'AGENT_SPENDER' }, recoveryAddress: ctx.recovery });
    expect(s.instruction).toContain(s.accountAddress);
  });

  it('a retry sends nothing and returns the hash of every step from the chain', async () => {
    const sent = await sentByBroadcaster();
    const again = await setup(ctxB, params());
    expect(again.transactions.every((t) => !t.sentNow)).toBe(true);
    expect(again.transactions.map((t) => t.txHash)).toEqual(s.transactions.map((t) => t.txHash));
    expect(again.alreadyDone).toEqual(ALL_STEPS);
    for (const t of again.transactions) expect((await ctx.publicClient.getTransactionReceipt({ hash: t.txHash })).status).toBe('success');
    expect(await sentByBroadcaster()).toBe(sent);
  });

  it('setup refuses another agent, other rules, other payees and another recovery for the same application', async () => {
    const sent = await sentByBroadcaster();
    const random = () => privateKeyToAccount(generatePrivateKey()).address;
    expect((await setupError(ctx, params({ agentAddress: random() }))).code).toBe('conflict');
    expect((await setupError(ctx, params({ budget: 10n ** 9n }))).code).toBe('conflict');
    expect((await setupError(ctx, params({ payees: [payee, random()] }))).code).toBe('conflict');
    const otherRecovery = createSpendContext({ ...cfg, recoveryAddress: random() });
    expect((await setupError(otherRecovery, params())).message).toContain('recovery');
    expect(await sentByBroadcaster()).toBe(sent);
    expect(await fundedEvents(s.accountAddress)).toHaveLength(1);
  });

  it('an allowed payment completes; resubmitting it returns the same result from the chain (ac-allowed-payment)', async () => {
    const before = await usdcBalance(payee);
    const metaTx = await pay(s.accountAddress, 10_000n);
    const r = await submit(ctx, { metaTx, applicationId: app });
    executed = { metaTx, hash: r.txHash };
    expect(r).toMatchObject({ status: 'completed', scenario: 'pay', outer: 'success', inner: 'COMPLETED', reason: null, replayed: false });
    expect(await usdcBalance(payee)).toBe(before + 10_000n);
    const sent = await sentByBroadcaster();
    const again = await submit(ctxB, { metaTx, applicationId: app }); // another instance, after confirmation
    expect(again).toMatchObject({ status: 'completed', txHash: r.txHash, txId: r.txId, replayed: true });
    expect(await sentByBroadcaster()).toBe(sent);
    expect(await usdcBalance(payee)).toBe(before + 10_000n);
  });

  it('two instances relaying different payments for one agent nonce: exactly one is included', async () => {
    const before = await usdcBalance(payee);
    const broadcasterNonce = await sentByBroadcaster();
    const a = await pay(s.accountAddress, 10_000n);
    const b = await pay(s.accountAddress, 20_000n);
    const results = await Promise.allSettled([submit(ctx, { metaTx: a, applicationId: app }), submit(ctxB, { metaTx: b, applicationId: app })]);
    const ok = results.flatMap((r, i) => (r.status === 'fulfilled' ? [{ i, value: r.value as SubmitResult }] : []));
    expect(ok).toHaveLength(1);
    expect(ok[0]!.value.status).toBe('completed');
    const refused = (results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason;
    expect(refused).toBeInstanceOf(SubmitError);
    expect((refused as SubmitError).status).toBe(409);
    expect(await sentByBroadcaster()).toBe(broadcasterNonce + 1);
    expect(await usdcBalance(payee)).toBe(before + (ok[0]!.i === 0 ? 10_000n : 20_000n));
  });

  it('refuses without gas: foreign application, tampered call, re-signed digest, non-agent signer, unknown application', async () => {
    const sent = await sentByBroadcaster();
    const signed = await pay(s.accountAddress, 10_000n);
    expect(await submitError(ctx, signed, `${app}-other`)).toMatchObject({ status: 403, code: 'account_mismatch' });
    const bigger = await pay(s.accountAddress, 50_000n);
    const tampered: WireMetaTransaction = structuredClone(signed);
    tampered.txRecord.params.executionParams = bigger.txRecord.params.executionParams;
    tampered.data = bigger.data;
    expect(await submitError(ctx, tampered)).toMatchObject({ status: 422, code: 'invalid_envelope' }); // message is not this call's digest
    tampered.message = bigger.message; // the bigger call's digest under the smaller call's signature
    expect(await submitError(ctx, tampered)).toMatchObject({ status: 403, code: 'invalid_signature' });
    expect(await submitError(ctx, await pay(s.accountAddress, 10_000n, payee, generatePrivateKey()))).toMatchObject({ status: 403, code: 'signer_not_agent' });
    const unknown = `${app}-never`;
    const elsewhere = { ...signed, params: { ...signed.params, handlerContract: accountAddressFor(ctx, unknown) } };
    expect(await submitError(ctx, elsewhere, unknown)).toMatchObject({ status: 404, code: 'account_not_found' });
    expect(await sentByBroadcaster()).toBe(sent);
  });

  it('relays a rule-breaking payment without filtering; the chain rejects it (ac-relay-no-filter, ac-over-limit)', async () => {
    const before = await usdcBalance(payee);
    const r = await submit(ctx, { metaTx: await pay(s.accountAddress, 100_000n), applicationId: app });
    expect(r).toMatchObject({ status: 'rejected', outer: 'success', inner: 'FAILED', reason: 'OverPaymentLimit', reasonSource: 'receipt-log', requirement: 2 });
    expect(await usdcBalance(payee)).toBe(before);
  });

  it('the direct transfer is relayed once per application; the next payment with the same nonce goes through (ac-no-permission)', async () => {
    const metaTx = await probe(s.accountAddress);
    const r = await submit(ctx, { metaTx, applicationId: app });
    expect(r).toMatchObject({ status: 'rejected', scenario: 'probe', outer: 'reverted', inner: null, reason: 'NoPermission', reasonSource: 'trace', txId: null });
    const sent = await sentByBroadcaster();
    expect(await submit(ctxB, { metaTx, applicationId: app })).toMatchObject({ txHash: r.txHash, reason: 'NoPermission', replayed: true });
    const anotherProbe = await signDirectTransfer({ ...signer(s.accountAddress, agentKey), usdc: ctx.usdc, to: payee, amount: 20_000n });
    expect(await submitError(ctxB, anotherProbe)).toMatchObject({ status: 409, code: 'already_rejected' });
    expect(await sentByBroadcaster()).toBe(sent);
    const next = await submit(ctx, { metaTx: await pay(s.accountAddress, 10_000n), applicationId: app });
    expect(next).toMatchObject({ status: 'completed', inner: 'COMPLETED' });
    expect(await submit(ctxB, { metaTx, applicationId: app })).toMatchObject({ txHash: r.txHash, replayed: true });
    expect(await sentByBroadcaster()).toBe(sent + 1);
  });

  it('caps relayed payments per application from the chain, without gas', async () => {
    const limited = createSpendContext({ ...cfg, maxPayAttempts: 4 }); // 4 pay records are on chain now
    const sent = await sentByBroadcaster();
    expect(await submitError(limited, await pay(s.accountAddress, 10_000n))).toMatchObject({ status: 409, code: 'attempt_limit' });
    expect(await sentByBroadcaster()).toBe(sent);
  });

  it('does not spend broadcaster gas when the payment history cannot be read', async () => {
    const signed = await pay(s.accountAddress, 10_000n);
    const sent = await sentByBroadcaster();
    const direct = (await collect(ctx, app)).evidence.find(e => e.call === 'USDC.transfer')!;
    const original = ctxB.publicClient.getTransactionReceipt;
    const stub = vi.spyOn(ctxB.publicClient, 'getTransactionReceipt').mockImplementation(args => {
      if (args.hash === direct.txHash) throw new Error('historical RPC unavailable');
      return original(args);
    });
    try {
      await expect(submit(ctxB, { metaTx: signed, applicationId: app })).rejects.toThrow('historical RPC unavailable');
      await expect(collect(ctxB, app)).rejects.toThrow('historical RPC unavailable');
      expect(await sentByBroadcaster()).toBe(sent);
    } finally {
      stub.mockRestore();
    }
  });

  it('a retry after spending began sends nothing and does not fund again', async () => {
    const balance = await usdcBalance(s.accountAddress);
    expect(balance).toBeLessThan(rules.budget);
    const again = await setup(ctxB, params());
    expect(again.transactions.every((t) => !t.sentNow)).toBe(true);
    expect(BigInt(again.rules.spent)).toBe(rules.budget - balance);
    expect(await usdcBalance(s.accountAddress)).toBe(balance);
    expect(await fundedEvents(s.accountAddress)).toHaveLength(1);
  });

  it('corrupted rights stop a pending funding; a funded Account is never re-funded; a working direct transfer is never relayed', async () => {
    // D: funding fails (the owner has no USDC), then the owner widens the agent's rights before the retry.
    const appD = `${app}-d`;
    const held = await usdcBalance(ctx.licensr);
    await dealUsdc(ctx.licensr, 0n);
    expect((await setupError(ctx, params({ applicationId: appD }))).code).toBe('inner_failed');
    await dealUsdc(ctx.licensr, held);
    const accountD = accountAddressFor(ctx, appD);
    expect(await submitError(ctx, await pay(accountD, 10_000n), appD)).toMatchObject({ status: 409, code: 'application_not_ready' });
    await grantAgentTransfer(accountD);
    const e = await setupError(ctx, params({ applicationId: appD }));
    expect(e.code).toBe('conflict');
    expect(e.message).toContain('unexpected grant');
    expect(await fundedEvents(accountD)).toHaveLength(0);
    expect(await usdcBalance(ctx.licensr)).toBe(held);

    // The funded Account with widened rights: setup refuses and funds nothing more.
    await grantAgentTransfer(s.accountAddress);
    expect((await setupError(ctx, params())).code).toBe('conflict');
    expect(await fundedEvents(s.accountAddress)).toHaveLength(1);
    expect(await usdcBalance(ctx.licensr)).toBe(held);

    // E: funded, then widened; its direct transfer would pass, so the relay refuses it without gas.
    const appE = `${app}-e`;
    const sE = await setup(ctx, params({ applicationId: appE }));
    await grantAgentTransfer(sE.accountAddress);
    const sent = await sentByBroadcaster();
    const refused = await submitError(ctx, await probe(sE.accountAddress), appE);
    expect(refused).toMatchObject({ status: 422, code: 'rejected_before_send' });
    expect(refused.message).toContain('got success');
    expect(await sentByBroadcaster()).toBe(sent);
  });

  it('collect reads every attempt from the chain after the timelock and the agent role changed; reverts need no hints (ac-collect)', async () => {
    const timeLockMeta = toFunctionSelector(basicAccountAbi.find((x) => x.type === 'function' && x.name === 'updateTimeLockRequestAndApprove') as never);
    await ownerChange(s.accountAddress, 'updateTimeLockRequestAndApprove', timeLockMeta, toFunctionSelector('executeTimeLockUpdate(uint256)'),
      encodeAbiParameters([{ type: 'uint256' }], [2n * 86_400n]), keccak256(toBytes('TIMELOCK_UPDATE')));
    await ownerChange(s.accountAddress, 'roleConfigBatchRequestAndApprove', SELECTOR.roleConfigMeta, SELECTOR.roleConfigExecute,
      roleConfigBatchExecutionParams(ctx.publicClient, zeroAddress, [
        { actionType: RoleConfigActionType.REVOKE_WALLET, data: encodeRevokeWallet(ctx.publicClient, zeroAddress, ROLE.agent, agent) },
      ]), OPERATION_TYPE.roleConfigBatch);
    expect(await ctx.publicClient.readContract({ address: s.accountAddress, abi: basicAccountAbi, functionName: 'getTimeLockPeriodSec' })).toBe(2n * 86_400n);
    expect(await ctx.publicClient.readContract({ address: s.accountAddress, abi: basicAccountAbi, functionName: 'hasRole', args: [ROLE.agent, agent] })).toBe(false);

    const c = await collect(ctx, app); // no hashes passed
    expect(c.evidence.map((e) => [e.status, e.reason, e.reasonSource, e.requirement, e.amount, e.call, e.source])).toEqual([
      ['COMPLETED', null, null, null, '10000', 'SpendGuard.pay', 'account-log'],
      ['COMPLETED', null, null, null, expect.stringMatching(/^(10000|20000)$/), 'SpendGuard.pay', 'account-log'],
      ['FAILED', 'OverPaymentLimit', 'receipt-log', 2, '100000', 'SpendGuard.pay', 'account-log'],
      ['REVERTED', 'NoPermission', 'trace', null, '10000', 'USDC.transfer', 'reverted-tx'],
      ['COMPLETED', null, null, null, '10000', 'SpendGuard.pay', 'account-log'],
    ]);
    expect(c.evidence.map((e) => e.order)).toEqual([1, 2, 3, 4, 5]);
    expect(c.evidence.every((e) => e.signer === agent)).toBe(true);
    expect(c.summary).toMatchObject({ attempts: 5, completed: 3, rejected: 2 });
    expect(c.summary.paid).toBe(String(rules.budget - (await usdcBalance(s.accountAddress))));
    const mint = await ctx.publicClient.getTransactionReceipt({ hash: s.transactions[0]!.txHash });
    expect(c.range.fromBlock).toBe(String(mint.blockNumber));
    for (const e of c.evidence) expect(e.explorerUrl).toBe(`${ctx.explorer}/tx/${e.txHash}`);

    // Without a trace API the outer revert keeps its place, but its reason is not claimed (an estimate is not evidence).
    const noTrace = await collect(createSpendContext({ ...cfg, trace: false }), app);
    expect(noTrace.evidence[3]).toMatchObject({ status: 'REVERTED', reason: null, reasonSource: null, call: 'USDC.transfer', txHash: c.evidence[3]!.txHash });

    // Every terminal pay record of the Account is in the evidence.
    const logs = await ctx.publicClient.getContractEvents({
      address: s.accountAddress,
      abi: ENGINE_BLOX_EVENTS_ABI,
      eventName: 'TransactionEvent',
      args: { functionHash: SELECTOR.pay },
      fromBlock: mint.blockNumber,
    });
    expect(logs.filter((l) => [5, 6].includes(Number((l.args as { status: number }).status))).map((l) => l.transactionHash).sort()).toEqual(
      c.evidence.filter((e) => e.source === 'account-log').map((e) => e.txHash).sort(),
    );
  });
  it('restores the confirmed hash after expiry and role revocation, and never restores the revoked assignment', async () => {
    const sent = await sentByBroadcaster();
    const ownerNonce = await ctx.publicClient.getTransactionCount({ address: ctx.licensr });
    await ctx.publicClient.request({ method: 'evm_increaseTime' as never, params: [3600] as never });
    await ctx.publicClient.request({ method: 'evm_mine' as never });
    expect(await submit(ctxB, { applicationId: app, metaTx: executed.metaTx })).toMatchObject({ txHash: executed.hash, replayed: true });
    for (const who of [agent, privateKeyToAccount(generatePrivateKey()).address])
      expect(await setupError(ctxB, params({ agentAddress: who }))).toMatchObject({ code: 'conflict' });
    expect(await sentByBroadcaster()).toBe(sent);
    expect(await ctx.publicClient.getTransactionCount({ address: ctx.licensr })).toBe(ownerNonce);
  });

  it('reconstructs same-block grants and revocations in receipt order and charges every sponsored outer revert to the pay cap', async () => {
    const id = app + '-same-block';
    const account = (await setup(ctx, params({ applicationId: id }))).accountAddress;
    const minePair = async (add: boolean) => {
      const update = await signWalletRole(account, add);
      const payment = await pay(account, add ? 2n : 1n);
      const calls = [handlerCall('roleConfigBatchRequestAndApprove', update), handlerCall('requestAndApproveExecution', fromWire(payment))];
      const [updateReceipt, payReceipt] = await mineTogether(account, calls);
      assertInnerSuccess(updateReceipt!, { address: account, abi: ALL_ERROR_ABI });
      expect(payReceipt!.blockHash).toBe(updateReceipt!.blockHash);
      expect(payReceipt!.transactionIndex).toBeGreaterThan(updateReceipt!.transactionIndex);
      expect(payReceipt!.status).toBe(add ? 'success' : 'reverted');
      return { hash: payReceipt!.transactionHash, payment };
    };
    const revoked = await minePair(false);
    const granted = await minePair(true);
    const evidence = await collect(ctxB, id);
    expect(evidence.evidence.map(e => e.txHash)).toEqual([granted.hash]); // false positive and false negative
    const blockReceipts = ctxB.publicClient.getBlockReceipts;
    const receipts = vi.spyOn(ctxB.publicClient, 'getBlockReceipts').mockImplementation(async args => (await blockReceipts(args)).slice(1));
    try {
      await expect(collect(ctxB, id)).rejects.toThrow('incomplete receipts');
    } finally { receipts.mockRestore(); }
    const limited = createSpendContext({ ...cfg, maxPayAttempts: 2 });
    const sent = await sentByBroadcaster();
    expect(await submit(limited, { applicationId: id, metaTx: revoked.payment })).toMatchObject({ txHash: revoked.hash, replayed: true, outer: 'reverted' });
    expect(await submitError(limited, await pay(account, 3n), id)).toMatchObject({ code: 'attempt_limit' });
    expect(await sentByBroadcaster()).toBe(sent);
    const direct = await submit(limited, { applicationId: id, metaTx: await probe(account) });
    expect(direct).toMatchObject({ scenario: 'probe', reason: 'NoPermission' });
    expect(await sentByBroadcaster()).toBe(sent + 1); // cap = 2 counted pay attempts + 1 probe
    const another = await signDirectTransfer({ ...signer(account, agentKey), usdc: ctx.usdc, to: payee, amount: 99n });
    expect(await submitError(limited, another, id)).toMatchObject({ code: 'already_rejected' });
    expect(await sentByBroadcaster()).toBe(sent + 1);
  });

  it('recovers the actual fund and payment from chain when the wait returns an unrelated receipt hash', async () => {
    const id = app + '-lost-receipt';
    const wrongHash = keccak256(toBytes('unrelated replacement'));
    const wait = ctxB.publicClient.waitForTransactionReceipt;
    const waitStub = vi.spyOn(ctxB.publicClient, 'waitForTransactionReceipt').mockImplementation(async args => {
      const receipt = await wait(args);
      const isFund = receipt.logs.some(log => log.address.toLowerCase() === ctx.spendGuard.toLowerCase() &&
        log.topics[0] === keccak256(toBytes('Funded(address,uint256)')));
      if (isFund) return { ...receipt, transactionHash: wrongHash };
      return receipt;
    });
    try {
      const configured = await setup(ctxB, params({ applicationId: id }));
      const funded = await fundedEvents(configured.accountAddress);
      expect(funded).toHaveLength(1);
      expect(configured.transactions.find(t => t.step === 'fund')?.txHash).toBe(funded[0]!.transactionHash);
      const request = { applicationId: id, metaTx: await pay(configured.accountAddress, 1n) };
      const nonce = await sentByBroadcaster();
      waitStub.mockImplementationOnce(async args => ({ ...await wait(args), transactionHash: wrongHash }));
      await expect(submit(ctxB, request)).rejects.toThrow('receipt does not match');
      const replayed = await submit(ctx, request);
      expect(replayed).toMatchObject({ status: 'completed', replayed: true });
      expect(replayed.txHash).not.toBe(wrongHash);
      expect(await sentByBroadcaster()).toBe(nonce + 1);
    } finally { waitStub.mockRestore(); }
  });

  it('recovers the same pending hash at the same snapshot and replays it after inclusion', async () => {
    const applicationId = app + '-pending-retry';
    const { accountAddress: account } = await setup(ctx, params({ applicationId }));
    const metaTx = await pay(account, 1n);
    const data = handlerCall('requestAndApproveExecution', fromWire(metaTx));
    const snapshot = await relaySnapshot(ctx);
    await ctx.publicClient.request({ method: 'evm_setAutomine' as never, params: [false] as never });
    let hash: Hex;
    try {
      hash = await sendOnSnapshot(ctx, snapshot, account, data, PAY_OUTER_GAS);
      expect((await ctx.publicClient.getTransaction({ hash })).blockNumber).toBeNull();
      expect(await sentByBroadcaster()).toBe(snapshot.broadcasterNonce);

      const retrySnapshot = await relaySnapshot(ctxB);
      expect(retrySnapshot).toEqual(snapshot);
      const refusedSend = vi.fn(async (_request: { method: string; params: [Hex] }) => {
        throw new Error('already known');
      });
      const rpc = vi.spyOn(ctxB.publicClient, 'request').mockImplementationOnce(refusedSend);
      try {
        expect(await sendOnSnapshot(ctxB, retrySnapshot, account, data, PAY_OUTER_GAS)).toBe(hash);
        expect(refusedSend).toHaveBeenCalledTimes(1);
        const [request] = refusedSend.mock.calls[0]!;
        expect(request.method).toBe('eth_sendRawTransaction');
        expect(keccak256(request.params[0])).toBe(hash);
      } finally {
        rpc.mockRestore();
      }
      await ctx.publicClient.request({ method: 'evm_mine' as never });
    } finally {
      await ctx.publicClient.request({ method: 'evm_setAutomine' as never, params: [true] as never });
    }

    expect(await submit(ctxB, { applicationId, metaTx })).toMatchObject({ txHash: hash, replayed: true, outer: 'success' });
    expect(await sentByBroadcaster()).toBe(snapshot.broadcasterNonce + 1);
  });

  it('proves revoke, attempt and regrant in one block even when filtered ComponentEvents are missing', async () => {
    const id = app + '-same-edges';
    const { accountAddress: account } = await setup(ctx, params({ applicationId: id }));
    const [revoke, grant, payment] = await Promise.all([signWalletRole(account, false), signWalletRole(account, true), pay(account, 1n)]);
    const next = { ...grant, params: { ...grant.params, nonce: revoke.params.nonce + 1n } };
    next.message = await metaDigest(ctx, account, next);
    next.signature = await ctx.owner!.account.sign({ hash: next.message });
    const [first, middle, last] = await mineTogether(account, [
      handlerCall('roleConfigBatchRequestAndApprove', revoke),
      handlerCall('requestAndApproveExecution', fromWire(payment)),
      handlerCall('roleConfigBatchRequestAndApprove', next),
    ]);
    assertInnerSuccess(first!, { address: account, abi: ALL_ERROR_ABI });
    assertInnerSuccess(last!, { address: account, abi: ALL_ERROR_ABI });
    expect(middle!.status).toBe('reverted');
    expect([first!.blockHash, last!.blockHash]).toEqual([middle!.blockHash, middle!.blockHash]);
    expect(first!.transactionIndex).toBeLessThan(middle!.transactionIndex);
    expect(middle!.transactionIndex).toBeLessThan(last!.transactionIndex);
    for (const blockNumber of [middle!.blockNumber - 1n, middle!.blockNumber]) {
      await expect(ctx.publicClient.readContract({
        address: account, abi: basicAccountAbi, functionName: 'hasRole', args: [ROLE.agent, agent], blockNumber,
      })).resolves.toBe(true);
    }

    const filtered = vi.spyOn(ctxB.publicClient, 'getLogs').mockResolvedValue([]);
    const reads = vi.spyOn(ctxB.publicClient, 'getBlockReceipts');
    try {
      expect((await collect(ctxB, id)).evidence).toEqual([]);
      expect(reads).toHaveBeenCalledExactlyOnceWith({ blockHash: middle!.blockHash });

      reads.mockRejectedValueOnce(new Error('receipt RPC outage'));
      await expect(collect(ctxB, id)).rejects.toThrow('receipt RPC outage');

      reads.mockRejectedValueOnce(new MethodNotFoundRpcError(new Error('unsupported')));
      expect((await collect(ctxB, id)).evidence).toEqual([]);
      reads.mockRejectedValueOnce(new MethodNotFoundRpcError(new Error('unsupported')));
      const getReceipt = ctxB.publicClient.getTransactionReceipt;
      const missing = vi.spyOn(ctxB.publicClient, 'getTransactionReceipt').mockImplementation(async args => {
        if (args.hash === first!.transactionHash) throw new Error('missing role-mutation receipt');
        return getReceipt(args);
      });
      try {
        await expect(collect(ctxB, id)).rejects.toThrow('missing role-mutation receipt');
      } finally {
        missing.mockRestore();
      }
    } finally {
      reads.mockRestore();
      filtered.mockRestore();
    }
  });

  it('pins the broadcaster from mint and rejects rotated history after the original key is restored', async () => {
    const id = app + '-rotation';
    const { accountAddress: account } = await setup(ctx, params({ applicationId: id }));
    const metaTx = await pay(account, 1n);
    const paid = await submit(ctx, { applicationId: id, metaTx });
    expect((await collect(ctx, id)).evidence.map(row => row.txHash)).toEqual([paid.txHash]);
    expect((await setup(ctxB, params({ applicationId: id }))).transactions.every(tx => !tx.sentNow)).toBe(true);
    const other = createSpendContext({ ...cfg, broadcasterKey: generatePrivateKey() });
    await expect(collect(other, id)).rejects.toThrow('differs from the original Account broadcaster');
    expect(await submitError(other, metaTx, id)).toMatchObject({ code: 'broadcaster_history' });

    const rotate = async (from: Address, to: Address) => {
      const owner = ctx.owner!;
      const common = { address: account, abi: basicAccountAbi, account: owner.account, chain: ctx.chain };
      const request = await owner.wallet.writeContract({ ...common, functionName: 'updateBroadcasterRequest', args: [to, from] });
      const txId = txIdFromReceipt(await ctx.publicClient.waitForTransactionReceipt({ hash: request }), { address: account });
      expect(txId).toBeDefined();
      await ctx.publicClient.request({ method: 'evm_increaseTime' as never, params: [86_401] as never });
      const approval = await owner.wallet.writeContract({
        ...common, functionName: 'updateBroadcasterDelayedApproval', args: [txId], gas: 2_000_000n,
      });
      assertInnerSuccess(await ctx.publicClient.waitForTransactionReceipt({ hash: approval }), { address: account, abi: ALL_ERROR_ABI });
    };
    await rotate(ctx.broadcaster.address, other.broadcaster.address);
    await expect(collect(ctx, id)).rejects.toThrow('current Account broadcaster differs');
    await expect(collect(other, id)).rejects.toThrow('differs from the original Account broadcaster');
    await ctx.publicClient.request({ method: 'anvil_setBalance' as never, params: [other.broadcaster.address, toHex(parseEther('1'))] as never });
    const duringRotation = await sendHandler(other, account, 'requestAndApproveExecution', fromWire(await pay(account, 2n)), PAY_OUTER_GAS);
    assertInnerSuccess(await ctx.publicClient.waitForTransactionReceipt({ hash: duringRotation }), { address: account, abi: ALL_ERROR_ABI });
    await rotate(other.broadcaster.address, ctx.broadcaster.address);

    const sent = await sentByBroadcaster();
    await expect(collect(ctx, id)).rejects.toThrow('was rotated after mint');
    expect(await submitError(ctx, metaTx, id)).toMatchObject({ code: 'broadcaster_history', message: expect.stringContaining('rotated') });
    expect(await submitError(ctx, await pay(account, 2n), id)).toMatchObject({ code: 'broadcaster_history' });
    expect(await setupError(ctx, params({ applicationId: id }))).toMatchObject({ code: 'conflict', message: expect.stringContaining('rotated') });
    expect(await sentByBroadcaster()).toBe(sent);
  });

  it('fails collection when a terminal pay has no matching sponsored transaction, even if the log is missing', async () => {
    const id = app + '-unmatched-pay';
    const { accountAddress: account } = await setup(ctx, params({ applicationId: id }));
    const payIntent = fromWire(await pay(account, 1n)).txRecord.params;
    const nonSponsored = await signMetaTx(ctx.publicClient, ctx.chain, account, SELECTOR.requestAndApproveExecution, {
      target: ctx.spendGuard, selector: SELECTOR.pay, params: payIntent.executionParams, operationType: OPERATION_TYPE.pay, gasLimit: 300_000n,
    }, { address: agent, key: agentKey });
    const hash = await sendHandler(ctx, account, 'requestAndApproveExecution', nonSponsored, 2_000_000n);
    assertInnerSuccess(await ctx.publicClient.waitForTransactionReceipt({ hash }), { address: account, abi: ALL_ERROR_ABI });
    await expect(collect(ctx, id)).rejects.toThrow('unmatched terminal pay');
    const getEvents = ctxB.publicClient.getContractEvents;
    const filtered = vi.spyOn(ctxB.publicClient, 'getContractEvents').mockImplementation(async args => {
      const all = await getEvents(args);
      return all.filter(log => log.transactionHash !== hash);
    });
    try {
      await expect(collect(ctxB, id)).rejects.toThrow('unmatched terminal pay');
    } finally {
      filtered.mockRestore();
    }
  });

});
