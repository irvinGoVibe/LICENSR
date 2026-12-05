// Offline checks: everything here must be decided before the module touches the chain.
// The transport records and refuses every RPC call, so `rpc.length === 0` proves no gas and no reads.
import { concat, custom, encodeAbiParameters, getAddress, keccak256, toBytes, toFunctionSelector, zeroAddress, zeroHash, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  accountAddressFor,
  applicationSalt,
  collect,
  CollectError,
  createSpendContext,
  fromWire,
  OPERATION_TYPE,
  SELECTOR,
  setup,
  SetupError,
  spendConfigFromEnv,
  SpendConfigError,
  submit,
  SubmitError,
  toWire,
  type WireMetaTransaction,
} from '../src/index.js';
import { metaDigest, waitForExactReceipt } from '../src/chain.js';
import { decodeAmountParams } from '../src/submit.js';

const rpc: string[] = [];
const offline = custom({
  request: async ({ method }) => {
    rpc.push(method);
    throw new Error(`offline transport: ${method}`);
  },
});
beforeEach(() => {
  rpc.length = 0;
});

const licensrKey = generatePrivateKey();
const licensr = privateKeyToAccount(licensrKey).address;
const broadcasterKey = generatePrivateKey();
const recoveryAddress = privateKeyToAccount(generatePrivateKey()).address;
const spendGuardAddress = getAddress('0x00000000000000000000000000000000000005e0');
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const ctx = createSpendContext({ transport: offline, spendGuardAddress, licensrAddress: licensr, licensrKey, broadcasterKey, recoveryAddress });
const agent = privateKeyToAccount(generatePrivateKey()).address;
const payee = privateKeyToAccount(generatePrivateKey()).address;
const account = accountAddressFor(ctx, 'app-1');

const amountParams = (to: string, amount: bigint) => encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [to as Hex, amount]);
const SIG = `0x${'11'.repeat(64)}1b` as Hex; // canonical shape: low s, v = 27
/** Flips the case of one hex letter: a mixed-case address with a broken EIP-55 checksum. */
const flipCase = (a: string) => {
  const i = [...a].findIndex((c, j) => j > 1 && /[a-fA-F]/.test(c));
  return a.slice(0, i) + (a[i] === a[i]!.toLowerCase() ? a[i]!.toUpperCase() : a[i]!.toLowerCase()) + a.slice(i + 1);
};

/** A canonical signed request-and-approve for app-1 (signature content is irrelevant before chain checks). */
function wire(o: { to?: string; amount?: bigint; target?: string; selector?: Hex; operationType?: Hex; params?: Hex } = {}): WireMetaTransaction {
  const params = o.params ?? amountParams(o.to ?? payee, o.amount ?? 10_000n);
  const selector = o.selector ?? SELECTOR.pay;
  return {
    txRecord: {
      txId: '0',
      releaseTime: '1796518385',
      status: 1,
      params: {
        requester: agent,
        target: (o.target ?? spendGuardAddress) as Hex,
        value: '0',
        gasLimit: '200000',
        operationType: o.operationType ?? OPERATION_TYPE.pay,
        executionSelector: selector,
        executionParams: params,
      },
      message: zeroHash,
      resultHash: zeroHash,
      payment: { recipient: zeroAddress, nativeTokenAmount: '0', erc20TokenAddress: zeroAddress, erc20TokenAmount: '0' },
    },
    params: {
      chainId: '8453',
      nonce: '0',
      handlerContract: account,
      handlerSelector: SELECTOR.requestAndApproveExecution,
      action: 3,
      deadline: '99999999999',
      maxGasPrice: '0',
      signer: agent,
    },
    message: keccak256(toBytes('digest')),
    signature: SIG,
    data: concat([selector, params]),
  };
}

async function submitError(metaTx: unknown, applicationId: unknown = 'app-1') {
  const e = await submit(ctx, { metaTx, applicationId }).catch((x: unknown) => x);
  expect(e).toBeInstanceOf(SubmitError);
  return e as SubmitError;
}

describe('deterministic Account per application', () => {
  it('derives the same Account for the same applicationId without any RPC', () => {
    expect(accountAddressFor(ctx, 'app-1')).toBe(account);
    expect(accountAddressFor(ctx, 'app-2')).not.toBe(account);
    expect(applicationSalt('app-1')).not.toBe(applicationSalt('app-2'));
    expect(rpc).toHaveLength(0);
  });

  it('binds the address to the Licensr minter, so another key derives a different Account', () => {
    const otherKey = generatePrivateKey();
    const other = createSpendContext({ transport: offline, spendGuardAddress, licensrAddress: privateKeyToAccount(otherKey).address, broadcasterKey });
    expect(accountAddressFor(other, 'app-1')).not.toBe(account);
  });
});

describe('wire format is strict and canonical', () => {
  it('round-trips a meta-transaction', () => {
    const m = fromWire(wire());
    expect(fromWire(JSON.parse(JSON.stringify(toWire(m))))).toEqual(m);
    expect(m.txRecord.params.gasLimit).toBe(200_000n);
  });

  const variants: Array<[string, (w: Record<string, any>) => void]> = [
    ['a non-object', (w) => Object.assign(w, { txRecord: 'x' })],
    ['an unknown field', (w) => (w.extra = 1)],
    ['a missing field', (w) => delete w.params.deadline],
    ['uint256 as a number', (w) => (w.params.nonce = 0)],
    ['uint256 with a leading zero', (w) => (w.params.nonce = '01')],
    ['uint256 with a sign', (w) => (w.params.deadline = '+99999999999')],
    ['uint256 above 2^256-1', (w) => (w.params.deadline = (2n ** 256n).toString())],
    ['an enum as a string', (w) => (w.params.action = '3')],
    ['uppercase hex bytes', (w) => (w.signature = w.signature.toUpperCase().replace('0X', '0x'))],
    ['a bad EIP-55 checksum', (w) => (w.params.signer = flipCase(getAddress(w.params.signer)))],
    ['a short signature', (w) => (w.signature = '0x1234')],
  ];
  it.each(variants)('rejects %s with 400 before any RPC', async (_label, mutate) => {
    const w = structuredClone(wire()) as Record<string, any>;
    mutate(w);
    const e = await submitError(w);
    expect([e.status, e.code]).toEqual([400, 'invalid_request']);
    expect(rpc).toHaveLength(0);
  });
});

describe('submit: refusals before gas (no RPC)', () => {
  it('requires the applicationId and its own Account', async () => {
    const missing = await submit(ctx, { metaTx: wire() } as never).catch((x: unknown) => x);
    expect([(missing as SubmitError).status, (missing as SubmitError).code]).toEqual([400, 'invalid_request']);
    expect((await submitError(wire(), '')).status).toBe(400);
    const e = await submitError(wire(), 'app-2');
    expect([e.status, e.code]).toEqual([403, 'account_mismatch']);
    expect(rpc).toHaveLength(0);
  });

  const envelope: Array<[string, (w: WireMetaTransaction) => void, string]> = [
    ['wrong chain', (w) => (w.params.chainId = '1'), 'wrong_chain'],
    ['another handler', (w) => (w.params.handlerSelector = SELECTOR.roleConfigMeta), 'unsupported_handler'],
    ['another action', (w) => (w.params.action = 4), 'unsupported_action'],
    ['existing txId', (w) => (w.txRecord.txId = '5'), 'invalid_envelope'],
    ['status other than PENDING', (w) => (w.txRecord.status = 5), 'invalid_envelope'],
    ['non-zero record message', (w) => (w.txRecord.message = keccak256('0x01')), 'invalid_envelope'],
    ['native value', (w) => (w.txRecord.params.value = '1'), 'invalid_envelope'],
    ['attached payment', (w) => (w.txRecord.payment.erc20TokenAmount = '1'), 'invalid_envelope'],
    ['a gas price cap', (w) => (w.params.maxGasPrice = '1'), 'invalid_envelope'],
    ['requester other than signer', (w) => (w.txRecord.params.requester = payee), 'invalid_envelope'],
    ['another inner gas limit', (w) => (w.txRecord.params.gasLimit = '1000000'), 'invalid_envelope'],
    ['data that differs from params', (w) => (w.data = concat([SELECTOR.pay, amountParams(payee, 1n)])), 'invalid_envelope'],
    ['a high-s signature', (w) => (w.signature = `0x${'11'.repeat(32)}${'ff'.repeat(32)}1b`), 'invalid_envelope'],
    ['v = 0', (w) => (w.signature = `0x${'11'.repeat(64)}00`), 'invalid_envelope'],
  ];
  it.each(envelope)('refuses %s (422)', async (_label, mutate, code) => {
    const w = wire();
    mutate(w);
    const e = await submitError(w);
    expect([e.status, e.code]).toEqual([422, code]);
    expect(rpc).toHaveLength(0);
  });

  const approve = toFunctionSelector('approve(address,uint256)');
  const operations: Array<[string, Parameters<typeof wire>[0]]> = [
    ['USDC.approve', { target: USDC, selector: approve, operationType: OPERATION_TYPE.approve }],
    ['pay with the transfer operation type', { operationType: OPERATION_TYPE.transfer }],
    ['pay on USDC', { target: USDC }],
    ['transfer on SpendGuard', { selector: SELECTOR.transfer, operationType: OPERATION_TYPE.transfer }],
    ['an arbitrary selector', { selector: '0xdeadbeef' }],
  ];
  it.each(operations)('sponsors no other call: %s', async (_label, o) => {
    const e = await submitError(wire(o));
    expect([e.status, e.code]).toEqual([422, 'unsupported_operation']);
    expect(rpc).toHaveLength(0);
  });

  it('refuses non-canonical ABI params (dirty address bits, extra bytes)', async () => {
    const dirty = `0x${'ff'.repeat(12)}${payee.slice(2).toLowerCase()}${'00'.repeat(31)}01` as Hex;
    expect((await submitError(wire({ params: dirty }))).code).toBe('invalid_envelope');
    expect((await submitError(wire({ params: concat([amountParams(payee, 1n), '0x00']) }))).code).toBe('invalid_envelope');
    expect(rpc).toHaveLength(0);
  });

  it.each([
    ['an over-budget pay to an unknown payee', wire({ to: privateKeyToAccount(generatePrivateKey()).address, amount: 10n ** 12n })],
    ['the direct-transfer probe', wire({ target: USDC, selector: SELECTOR.transfer, operationType: OPERATION_TYPE.transfer })],
  ])('does not judge payee or amount: %s passes local checks and goes on to chain checks', async (_label, w) => {
    const e = await submit(ctx, { metaTx: w, applicationId: 'app-1' }).catch((x: unknown) => x);
    expect(e).not.toBeInstanceOf(SubmitError); // only the offline transport stopped it
    expect(rpc.length).toBeGreaterThan(0);
  });
});

describe('setup: parameter and key checks before any transaction', () => {
  const ok = { applicationId: 'app-1', agentAddress: agent, payees: [payee], perPaymentLimit: 50_000n, budget: 200_000n };
  it.each([
    ['agent is the Licensr key', { agentAddress: licensr }],
    ['agent is the broadcaster', { agentAddress: privateKeyToAccount(broadcasterKey).address }],
    ['agent is the recovery', { agentAddress: recoveryAddress }],
    ['no payees', { payees: [] }],
    ['duplicate payees', { payees: [payee, payee.toLowerCase()] }],
    ['payee is the Account', { payees: [account] }],
    ['zero limit', { perPaymentLimit: 0n }],
    ['number budget', { budget: 200000 as unknown as bigint }],
    ['empty applicationId', { applicationId: '' }],
  ])('rejects %s', async (_label, patch) => {
    const e = await setup(ctx, { ...ok, ...patch }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(SetupError);
    expect((e as SetupError).code).toBe('invalid_params');
    expect(rpc).toHaveLength(0);
  });

  it('needs the Licensr key and a recovery separate from owner and broadcaster', async () => {
    const relayOnly = createSpendContext({ transport: offline, spendGuardAddress, licensrAddress: licensr, broadcasterKey, recoveryAddress });
    expect(((await setup(relayOnly, ok).catch((x: unknown) => x)) as SetupError).code).toBe('config');
    for (const recovery of [licensr, privateKeyToAccount(broadcasterKey).address, undefined]) {
      const merged = createSpendContext({ transport: offline, spendGuardAddress, licensrAddress: licensr, licensrKey, broadcasterKey, recoveryAddress: recovery });
      const e = (await setup(merged, ok).catch((x: unknown) => x)) as SetupError;
      expect([e.code, e.message]).toEqual(['config', expect.stringContaining('recoveryAddress')]);
    }
    expect(rpc).toHaveLength(0);
  });
});

describe('config', () => {
  it('reads env and derives the Licensr address from its key', () => {
    const cfg = spendConfigFromEnv({ SPEND_GUARD_ADDRESS: spendGuardAddress, MODULE_BROADCASTER_KEY: broadcasterKey, LICENSR_PRIVATE_KEY: licensrKey });
    expect(cfg.licensrAddress).toBe(licensr);
    expect(() => spendConfigFromEnv({ MODULE_BROADCASTER_KEY: broadcasterKey, LICENSR_ADDRESS: licensr })).toThrow(SpendConfigError);
  });

  it('refuses a broadcaster equal to the Licensr key and a mismatched Licensr key', () => {
    expect(() => createSpendContext({ transport: offline, spendGuardAddress, licensrAddress: licensr, broadcasterKey: licensrKey })).toThrow(SpendConfigError);
    expect(() =>
      createSpendContext({ transport: offline, spendGuardAddress, licensrAddress: licensr, licensrKey: broadcasterKey, broadcasterKey: generatePrivateKey() }),
    ).toThrow(SpendConfigError);
  });

  it('uses the official createx-v1.1.0 catalog of Base', () => {
    expect(ctx.network.catalog).toBe('createx-v1.1.0');
    expect(ctx.factory).toBe('0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8');
    expect(ctx.usdc).toBe(USDC);
  });
});

describe('evidence helpers', () => {
  it('decodes pay params and ignores garbage', () => {
    expect(decodeAmountParams(amountParams(payee, 42n))).toEqual({ to: payee, amount: 42n });
    expect(decodeAmountParams('0x1234')).toBeNull();
  });

  it('collect refuses an empty applicationId', async () => {
    await expect(collect(ctx, '')).rejects.toBeInstanceOf(CollectError);
    expect(rpc).toHaveLength(0);
  });
});

describe('identifier, gas cap and receipt boundaries', () => {
  it('retries a failed protocolVersion lookup and caches the successful result per context', async () => {
    const other = createSpendContext({ transport: offline, spendGuardAddress, licensrAddress: licensr, broadcasterKey });
    const meta = fromWire(wire());
    const read = vi.spyOn(other.publicClient, 'readContract').mockRejectedValueOnce(new Error('temporary RPC failure')).mockResolvedValue('1.1.0');
    await expect(metaDigest(other, account, meta)).rejects.toThrow('temporary RPC failure');
    const digest = await metaDigest(other, account, meta);
    expect(await metaDigest(other, account, meta)).toBe(digest);
    expect(read).toHaveBeenCalledTimes(2);
    const ownRead = vi.spyOn(ctx.publicClient, 'readContract').mockResolvedValue('1.0.0');
    try {
      expect(await metaDigest(ctx, account, meta)).not.toBe(digest);
      expect(ownRead).toHaveBeenCalledTimes(1);
    } finally {
      ownRead.mockRestore();
    }
  });

  it.each(['\ud800', '\udfff', 'a\ud800x', '\udfff\ud800'])('rejects an isolated surrogate before account derivation and RPC', async id => {
    expect(() => applicationSalt(id)).toThrow();
    expect(() => accountAddressFor(ctx, id)).toThrow();
    expect((await submitError(wire(), id)).code).toBe('invalid_request');
    await expect(collect(ctx, id)).rejects.toMatchObject({ code: 'invalid_request' });
    await expect(setup(ctx, { applicationId: id, agentAddress: agent, payees: [payee], perPaymentLimit: 1n, budget: 2n })).rejects.toMatchObject({ code: 'invalid_params' });
    expect(rpc).toHaveLength(0);
    expect(applicationSalt('заявка🚀')).toBe(keccak256(toBytes('licensr:spend-guard:v1:заявка🚀')));
  });
  it.each([0, -1, 1.5, NaN, Infinity, 2 ** 53])('rejects invalid cap %s in config and env', cap => {
    expect(() => createSpendContext({ transport: offline, spendGuardAddress, licensrAddress: licensr, broadcasterKey, maxPayAttempts: cap })).toThrow(SpendConfigError);
    expect(() => spendConfigFromEnv({ SPEND_GUARD_ADDRESS: spendGuardAddress, MODULE_BROADCASTER_KEY: broadcasterKey, LICENSR_ADDRESS: licensr, SPEND_MAX_PAY_ATTEMPTS: String(cap) })).toThrow(SpendConfigError);
  });
  it('refuses a replacement receipt even if the RPC returns one', async () => {
    const wait = vi.spyOn(ctx.publicClient, 'waitForTransactionReceipt').mockResolvedValue({ transactionHash: zeroHash } as never);
    try {
      const hash = keccak256('0x01');
      await expect(waitForExactReceipt(ctx, hash, 3)).rejects.toThrow('does not match');
      expect(wait).toHaveBeenCalledWith({ hash, confirmations: 3, checkReplacement: false });
    } finally { wait.mockRestore(); }
  });
});
