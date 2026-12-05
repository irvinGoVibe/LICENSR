import { BasicFactory, GuardController, RuntimeRBAC } from '@bloxchain/sdk';
import { basicAccountAbi } from '@bloxchain/sdk/abi';
import { isAddressEqual, keccak256, toBytes, type Address, type Hex } from 'viem';
import type { SpendContext } from './context.js';

/** CREATE2 salt of the Account of one application. The address binds Licensr (minter = owner), index 0 and this salt. */
export function applicationSalt(applicationId: string): Hex {
  if (!validApplicationId(applicationId)) throw new Error('invalid applicationId');
  return keccak256(toBytes(`licensr:spend-guard:v1:${applicationId}`));
}

export function validApplicationId(applicationId: unknown): applicationId is string {
  return typeof applicationId === 'string' && applicationId.length > 0 && applicationId.length <= 200 && !/[\u0000-\u001f\uD800-\uDFFF]/u.test(applicationId);
}

/**
 * Deterministic Account address of an application (no database: the chain is the index).
 * Only the Licensr key can mint it — BasicFactory requires minter == owner and hashes the minter into the salt.
 */
export function accountAddressFor(ctx: SpendContext, applicationId: string): Address {
  return BasicFactory.computeCloneAddress(ctx.factory, ctx.implementation, {
    deployer: ctx.licensr,
    initialOwner: ctx.licensr,
    index: 0n,
    salt: applicationSalt(applicationId),
  });
}

export const factoryClient = (ctx: SpendContext, withOwner = false) =>
  new BasicFactory(ctx.publicClient, withOwner ? ctx.owner?.wallet : undefined, ctx.factory, ctx.chain, ctx.mintGas);

/** Account clients. Role-gated views are read as the broadcaster (it holds BROADCASTER_ROLE). */
export const guardClient = (ctx: SpendContext, account: Address) =>
  new GuardController(ctx.publicClient, ctx.broadcasterWallet, account, ctx.chain, ctx.broadcaster.address);
export const rbacClient = (ctx: SpendContext, account: Address) =>
  new RuntimeRBAC(ctx.publicClient, ctx.broadcasterWallet, account, ctx.chain, ctx.broadcaster.address);

export type OwnershipProblem = 'not_minted' | 'foreign_owner' | 'foreign_broadcaster';

/** Typed Account view at a block; role-gated views are read as the broadcaster. */
export function readAccount<F extends string>(ctx: SpendContext, account: Address, functionName: F, args: readonly unknown[] = [], blockNumber?: bigint) {
  return ctx.publicClient.readContract({
    address: account,
    abi: basicAccountAbi,
    functionName,
    args,
    account: ctx.broadcaster.address,
    blockNumber,
  } as never) as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/**
 * Whether an address is an Account of this service at a block: minted by the official BasicFactory,
 * owned by Licensr and broadcast by this module's key only.
 */
export async function ownershipProblem(ctx: SpendContext, account: Address, blockNumber?: bigint): Promise<OwnershipProblem | null> {
  if (!(await factoryClient(ctx).isClone(account))) return 'not_minted';
  const [owner, broadcasters] = (await Promise.all([
    readAccount(ctx, account, 'owner', [], blockNumber),
    readAccount(ctx, account, 'getBroadcasters', [], blockNumber),
  ])) as [Address, Address[]];
  if (!isAddressEqual(owner, ctx.licensr)) return 'foreign_owner';
  if (broadcasters.length !== 1 || !isAddressEqual(broadcasters[0]!, ctx.broadcaster.address)) return 'foreign_broadcaster';
  return null;
}
