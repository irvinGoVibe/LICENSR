import official from '@bloxchain/contracts/official-deployed-addresses.json' with { type: 'json' };
import {
  assertNetworkIsOfficial,
  basicFactorySendGasLimit,
  getOfficialBasicMint,
  resolveOfficialNetwork,
  type OfficialAddressesFile,
  type ResolvedOfficialNetwork,
} from '@bloxchain/sdk';
import {
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  isAddress,
  nonceManager,
  type Address,
  type Chain,
  type Hex,
  type PrivateKeyAccount,
  type PublicClient,
  type Transport,
  type WalletClient,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { base } from 'viem/chains';
import { DEFAULT_MAX_PAY_ATTEMPTS, OFFICIAL_CATALOG_ID, USDC_BY_CHAIN } from './constants.js';

export interface SpendConfig {
  /** JSON-RPC URL; default Base mainnet public RPC. Ignored when `transport` is given. */
  rpcUrl?: string;
  localFork?: boolean;
  /** Custom viem transport (tests, local fork). */
  transport?: Transport;
  /** Chain; default Base mainnet. Must be an official network of the Bloxchain catalog. */
  chain?: Chain;
  spendGuardAddress: string;
  /** Licensr address: owner of every Account and of SpendGuard. */
  licensrAddress: string;
  /** SECRET. Module broadcaster key: only sends Account transactions. */
  broadcasterKey: Hex;
  /** SECRET. Licensr key; needed by `setup` only (mint, SpendGuard rules, funding, owner signatures). */
  licensrKey?: Hex;
  /** Recovery address of new Accounts: a Licensr key separate from owner and broadcaster (required by `setup`). */
  recoveryAddress?: string;
  /** USDC token; default USDC of the chain. */
  usdcAddress?: string;
  /** Confirmations `setup` waits for; default 3 (public RPC nodes lag a block or two). */
  confirmations?: number;
  /** Receipt polling interval, ms. */
  pollingInterval?: number;
  /** Cap of relayed SpendGuard.pay records per application (default 50). */
  maxPayAttempts?: number;
  /** Try `debug_traceTransaction` for revert reasons of outer reverts (default true; null reason without it). */
  trace?: boolean;
  /** Block range of one eth_getLogs request (default 10 000; halved on RPC errors). */
  logChunk?: bigint;
}

export interface SpendContext {
  chain: Chain;
  publicClient: PublicClient;
  network: ResolvedOfficialNetwork;
  factory: Address;
  implementation: Address;
  mintGas: bigint;
  explorer: string;
  spendGuard: Address;
  usdc: Address;
  licensr: Address;
  recovery: Address;
  broadcaster: PrivateKeyAccount;
  broadcasterWallet: WalletClient;
  owner?: { account: PrivateKeyAccount; key: Hex; wallet: WalletClient };
  confirmations: number;
  maxPayAttempts: number;
  trace: boolean;
  logChunk: bigint;
  /** Serializes work per key inside this process (an optimization; cross-instance safety comes from the chain). */
  lock<T>(key: string, fn: () => Promise<T>): Promise<T>;
}

export class SpendConfigError extends Error {}

const addr = (v: string | undefined, name: string): Address => {
  if (!v || !isAddress(v, { strict: false })) throw new SpendConfigError(`${name} must be a 0x address`);
  return getAddress(v);
};

function payCap(value: number): number {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new SpendConfigError('maxPayAttempts must be a positive safe integer');
  return value;
}

export function createSpendContext(cfg: SpendConfig): SpendContext {
  const chain = cfg.chain ?? base;
  const network = resolveOfficialNetwork(official as OfficialAddressesFile, chain.id);
  assertNetworkIsOfficial(network);
  if (network.catalog !== OFFICIAL_CATALOG_ID)
    throw new SpendConfigError(`network ${network.network} uses catalog ${network.catalog}, expected ${OFFICIAL_CATALOG_ID}`);
  const { factory, implementation } = getOfficialBasicMint(network);

  const usdcDefault = USDC_BY_CHAIN[chain.id];
  const transport = cfg.transport ?? http(cfg.rpcUrl);
  const publicClient = createPublicClient({ chain, transport, pollingInterval: cfg.pollingInterval }) as PublicClient;
  const wallet = (account: PrivateKeyAccount) =>
    createWalletClient({ chain, transport, account, pollingInterval: cfg.pollingInterval }) as WalletClient;

  // No nonce manager: broadcaster transactions use the confirmed nonce of a snapshot (chain.ts sendOnSnapshot).
  const broadcaster = privateKeyToAccount(cfg.broadcasterKey);
  const licensr = addr(cfg.licensrAddress, 'licensrAddress');
  let owner: SpendContext['owner'];
  if (cfg.licensrKey) {
    const account = privateKeyToAccount(cfg.licensrKey, { nonceManager });
    if (account.address !== licensr) throw new SpendConfigError('licensrKey does not match licensrAddress');
    owner = { account, key: cfg.licensrKey, wallet: wallet(account) };
  }
  if (broadcaster.address === licensr) throw new SpendConfigError('broadcaster key must differ from the Licensr key');

  const queues = new Map<string, Promise<unknown>>();
  const lock = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    const prev = queues.get(key) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(fn);
    const tail = run.catch(() => undefined);
    queues.set(key, tail);
    void tail.then(() => queues.get(key) === tail && queues.delete(key));
    return run;
  };

  return {
    chain,
    publicClient,
    network,
    factory,
    implementation,
    mintGas: basicFactorySendGasLimit(network),
    explorer: cfg.localFork ? 'local-fork:' : (network.explorer ?? chain.blockExplorers?.default.url ?? '').replace(/\/$/, ''),
    spendGuard: addr(cfg.spendGuardAddress, 'spendGuardAddress'),
    usdc: addr(cfg.usdcAddress ?? usdcDefault, 'usdcAddress'),
    licensr,
    recovery: addr(cfg.recoveryAddress ?? licensr, 'recoveryAddress'),
    broadcaster,
    broadcasterWallet: wallet(broadcaster),
    owner,
    confirmations: cfg.confirmations ?? 3,
    maxPayAttempts: payCap(cfg.maxPayAttempts === undefined ? DEFAULT_MAX_PAY_ATTEMPTS : cfg.maxPayAttempts),
    trace: cfg.trace ?? true,
    logChunk: cfg.logChunk ?? 10_000n,
    lock,
  };
}

/** Reads module settings from env (see modules/spend-guard/README.md and .env.example). */
export function spendConfigFromEnv(env: NodeJS.ProcessEnv = process.env): SpendConfig {
  const need = (k: string) => {
    const v = env[k];
    if (!v) throw new SpendConfigError(`Missing env ${k}`);
    return v;
  };
  const cap = env.SPEND_MAX_PAY_ATTEMPTS;
  if (cap !== undefined && !/^\d+$/.test(cap))
    throw new SpendConfigError('SPEND_MAX_PAY_ATTEMPTS must be a positive decimal integer');
  const licensrKey = env.LICENSR_PRIVATE_KEY as Hex | undefined;
  const licensrAddress = env.LICENSR_ADDRESS || (licensrKey ? privateKeyToAccount(licensrKey).address : need('LICENSR_ADDRESS'));
  return {
    localFork: env.SPEND_LOCAL_FORK === '1',
    rpcUrl: env.SPEND_RPC_URL || env.RPC_URL || undefined,
    spendGuardAddress: need('SPEND_GUARD_ADDRESS'),
    licensrAddress,
    broadcasterKey: need('MODULE_BROADCASTER_KEY') as Hex,
    licensrKey,
    recoveryAddress: env.SPEND_RECOVERY_ADDRESS || undefined,
    usdcAddress: env.USDC_ADDRESS || undefined,
    confirmations: env.SPEND_CONFIRMATIONS ? Number(env.SPEND_CONFIRMATIONS) : undefined,
    maxPayAttempts: cap === undefined ? undefined : payCap(Number(cap)),
  };
}

export const txUrl = (ctx: SpendContext, hash: string) => `${ctx.explorer}/tx/${hash}`;
export const addressUrl = (ctx: SpendContext, a: string) => `${ctx.explorer}/address/${a}`;
