import {
  createPublicClient, createWalletClient, encodeFunctionData, http, isAddress, isHex,
  parseAbi, size, toHex, zeroAddress, zeroHash, type Address, type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { mainnet } from 'viem/chains';
import { namehash, normalize, packetToBytes } from 'viem/ens';
import { builderCodeSuffix } from './builder-code.js';
import { BASE } from './config.js';

export const ETH_REGISTRY: Address = '0xf60aba43e1f7f3dab1186ff03b561401c9df85e2';
const UNIVERSAL_RESOLVER: Address = '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe';
const BASE_COIN_TYPE = BigInt(0x80000000 + 8453);

export const ensKeys = {
  accreditation: 'io.licensr.accreditation',
  certificate: 'io.licensr.certificate',
  issuer: 'io.licensr.issuer',
} as const;

export const resolverAbi = parseAbi([
  'function getRecordId(bytes32 node) view returns (uint256)',
  'function setAddress(bytes name, uint256 coinType, bytes addr)',
  'function setText(bytes name, string key, string value)',
  'function multicall(bytes[] calls) returns (bytes[])',
]);

const registryAbi = parseAbi([
  'function getResolver(string label) view returns (address)',
  'function getSubregistry(string label) view returns (address)',
  'function findTokenId(string label) view returns (uint256)',
  'function ownerOf(uint256 tokenId) view returns (address)',
]);

export class EnsUnavailable extends Error {}
export class EnsNameTaken extends Error {}

export interface NameRecords {
  address: string | null;
  texts: Record<string, string | null>;
}

export interface EnsNames {
  parent: string;
  read(name: string, keys: readonly string[]): Promise<NameRecords>;
  publish?: (name: string, records: { address: string; texts: Record<string, string> }) => Promise<string>;
}

/**
 * ENS records carry Base mainnet data (coin type 8453 address, accreditation and certificate UIDs).
 * Writes are allowed only when the service's EAS network is Base mainnet; a Sepolia UID must never reach mainnet ENS.
 */
export const ensWritesAllowed = (baseChainId: bigint) => baseChainId === BASE.chainId;

export function assertEnsWritesAllowed(baseChainId: bigint): void {
  if (!ensWritesAllowed(baseChainId))
    throw new Error(`ENS records point to Base mainnet; publishing is disabled for CHAIN_ID=${baseChainId}`);
}

export function normalizeParent(value: string): string {
  const name = normalize(value);
  if (!/^[^.]+\.eth$/u.test(name)) throw new Error('ENS_PARENT_NAME must be a second-level .eth name');
  return name;
}

export function normalizeSubname(value: string, parent: string): string | null {
  try {
    const name = normalize(value);
    const suffix = '.' + parent;
    if (!name.endsWith(suffix)) return null;
    const label = name.slice(0, -suffix.length);
    return label && !label.includes('.') && new TextEncoder().encode(label).length <= 63 ? name : null;
  } catch {
    return null;
  }
}

export function ensTransport(rpcUrl: string) {
  return http(rpcUrl, { timeout: 5000, retryCount: 1 });
}

export function createEnsNames({ rpcUrl, parent: root, owner, privateKey, builderCode, baseChainId }: {
  rpcUrl: string; parent: string; owner: string; privateKey?: string;
  /** ERC-8021 builder code appended to the ENS write; unset → calldata unchanged. */
  builderCode?: string;
  /** EAS network of the service (CHAIN_ID). Anything but Base mainnet → read-only names, no `publish`. */
  baseChainId: bigint;
}): EnsNames {
  const parent = normalizeParent(root);
  const rootLabel = parent.slice(0, -4);
  const client = createPublicClient({
    chain: mainnet, transport: ensTransport(rpcUrl), cacheTime: 0, ccipRead: false,
  });
  async function hasTrustedOwner(blockNumber: bigint) {
    const registry = { address: ETH_REGISTRY, abi: registryAbi, blockNumber } as const;
    const token = await client.readContract({ ...registry, functionName: 'findTokenId', args: [rootLabel] });
    if (token === 0n) return false;
    const current = await client.readContract({ ...registry, functionName: 'ownerOf', args: [token] });
    return current.toLowerCase() === owner.toLowerCase();
  }

  const read: EnsNames['read'] = async (name, keys) => {
    try {
      const blockNumber = await client.getBlockNumber();
      if (!await hasTrustedOwner(blockNumber)) return { address: null, texts: {} };
      const context = { name, blockNumber, universalResolverAddress: UNIVERSAL_RESOLVER };
      const [address, ...values] = await Promise.all([
        client.getEnsAddress({ ...context, coinType: BASE_COIN_TYPE }),
        ...keys.map((key) => client.getEnsText({ ...context, key })),
      ]);
      return { address, texts: Object.fromEntries(keys.map((key, i) => [key, values[i]])) };
    } catch {
      throw new EnsUnavailable('Ethereum ENS lookup failed');
    }
  };

  if (!privateKey || !ensWritesAllowed(baseChainId)) return { parent, read };
  if (!isHex(privateKey) || size(privateKey) !== 32) throw new Error('Expected a 32-byte ENS signing key');
  const account = privateKeyToAccount(privateKey);
  if (account.address.toLowerCase() !== owner.toLowerCase()) throw new Error('ENS signing key does not match the parent owner');
  const dataSuffix = builderCodeSuffix(builderCode);
  const wallet = createWalletClient({ account, chain: mainnet, transport: ensTransport(rpcUrl), dataSuffix });
  return {
    parent, read,
    async publish(name, records) {
      if (name !== parent && normalizeSubname(name, parent) !== name) throw new Error('Name outside the Licensr namespace');
      if (!isAddress(records.address, { strict: false }) || records.address === zeroAddress) throw new Error('Invalid Base recipient');
      try {
        if (await client.getChainId() !== mainnet.id) throw new EnsUnavailable('ENS publishing requires Ethereum mainnet');
        const blockNumber = await client.getBlockNumber();
        const registry = { address: ETH_REGISTRY, abi: registryAbi, args: [rootLabel] as const, blockNumber };
        const [resolver, subregistry, resolved, nonce, trustedOwner] = await Promise.all([
          client.readContract({ ...registry, functionName: 'getResolver' }),
          client.readContract({ ...registry, functionName: 'getSubregistry' }),
          client.getEnsResolver({ name, blockNumber, universalResolverAddress: UNIVERSAL_RESOLVER }),
          client.getTransactionCount({ address: account.address, blockNumber }),
          hasTrustedOwner(blockNumber),
        ]);
        if (!trustedOwner) throw new EnsUnavailable('The configured Licensr wallet does not own the ENS parent');
        if (resolver === zeroAddress || resolver.toLowerCase() !== resolved.toLowerCase() || subregistry !== zeroAddress)
          throw new EnsUnavailable('ENS parent must use its own wildcard resolver without a child registry');
        const rid = (node: Hex) => client.readContract({
          address: resolver, abi: resolverAbi, functionName: 'getRecordId', args: [node], blockNumber,
        });
        const [record, defaultRecord] = await Promise.all([rid(namehash(name)), rid(zeroHash)]);
        if (defaultRecord !== 0n) throw new EnsUnavailable('ENS resolver has wildcard default records');
        if (record !== 0n) throw new EnsNameTaken(name);

        const wireName = toHex(packetToBytes(name));
        const calls = [
          encodeFunctionData({ abi: resolverAbi, functionName: 'setAddress', args: [wireName, BASE_COIN_TYPE, records.address as Address] }),
          ...Object.entries(records.texts).map(([key, value]) =>
            encodeFunctionData({ abi: resolverAbi, functionName: 'setText', args: [wireName, key, value] })),
        ];
        // The request carries dataSuffix into writeContract, which appends it once.
        const { request } = await client.simulateContract({
          account, address: resolver, abi: resolverAbi, functionName: 'multicall', args: [calls], blockNumber, dataSuffix,
        });
        // Pin the signer nonce to the block where the name was free. Concurrent requests
        // from any instance using this signer cannot both publish against the same snapshot.
        const hash = await wallet.writeContract({ ...request, nonce });
        const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 80_000 });
        if (receipt.status !== 'success' || receipt.transactionHash !== hash)
          throw new EnsUnavailable('ENS write could not be confirmed');
        return hash;
      } catch (error) {
        if (error instanceof EnsNameTaken || error instanceof EnsUnavailable) throw error;
        throw new EnsUnavailable('ENS write failed or conflicts with a pending Ethereum transaction. Check the name before retrying.');
      }
    },
  };
}
