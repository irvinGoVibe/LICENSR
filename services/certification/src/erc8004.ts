import {
  Contract, JsonRpcProvider, Signature, Wallet, ZeroHash, getAddress, isError,
  keccak256, toUtf8Bytes, verifyTypedData, type BaseWallet, type ContractTransactionResponse,
} from 'ethers';
import { BASE } from './config.js';
import { ChainError } from './eas.js';
import { canonicalJson } from './schemas.js';

export const IDENTITY_REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
export const REPUTATION_REGISTRY = '0x8004BAa17C55a88189AE136b182e5fdA19dE9b63';
const AGENT_REGISTRY = `eip155:${BASE.chainId}:${IDENTITY_REGISTRY}`;
const REGISTRATION_TYPE = 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1';
const MAX_TOKEN_ID = (1n << 256n) - 1n;
const CONFIRMATIONS = 3;

const IDENTITY_ABI = [
  'function balanceOf(address owner) view returns (uint256)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function tokenURI(uint256 tokenId) view returns (string)',
  'function register() returns (uint256)',
  'function setAgentURI(uint256 agentId, string newURI)',
  'function transferFrom(address from, address to, uint256 tokenId)',
  'event Registered(uint256 indexed agentId, string agentURI, address indexed owner)',
  'error ERC721NonexistentToken(uint256 tokenId)',
];

export const REPUTATION_ABI = [
  'function giveFeedback(uint256 agentId, int128 value, uint8 valueDecimals, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash)',
  'function readAllFeedback(uint256 agentId, address[] clientAddresses, string tag1, string tag2, bool includeRevoked) view returns (address[] clients, uint64[] feedbackIndexes, int128[] values, uint8[] valueDecimals, string[] tag1s, string[] tag2s, bool[] revokedStatuses)',
  'function revokeFeedback(uint256 agentId, uint64 feedbackIndex)',
];
export const CERTIFICATION_TAG = 'certification';

export interface AgentCard {
  name: string;
  description: string;
  services: { name: string; endpoint: string; version?: string }[];
  image?: string;
  x402Support?: boolean;
  tags?: string[];
}

export interface AgentRegistry {
  balanceOf(owner: string): Promise<bigint>;
  ownerOf(tokenId: bigint): Promise<string | null>;
  tokenURI(tokenId: bigint): Promise<string>;
  register(): Promise<{ tokenId: bigint; txHash: string }>;
  setAgentURI(tokenId: bigint, uri: string): Promise<string>;
  transfer(tokenId: bigint, to: string): Promise<string>;
  certify(tokenId: bigint, uid: string, verifyUrl: string): Promise<string>;
  hasCertification(tokenId: bigint, uid: string, licensrAddress: string): Promise<boolean>;
  revokeCertification(tokenId: bigint, uid: string): Promise<string | null>;
}

export const formatAgentId = (tokenId: bigint) => `${AGENT_REGISTRY}:${tokenId}`;

export function parseTokenId(value: string): bigint | null {
  if (!/^(0|[1-9][0-9]{0,77})$/.test(value)) return null;
  const tokenId = BigInt(value);
  return tokenId <= MAX_TOKEN_ID ? tokenId : null;
}

export function parseAgentId(value: string): bigint | null {
  const parts = value.split(':');
  if (parts.length !== 4 || parts[0] !== 'eip155' || parts[1] !== String(BASE.chainId) ||
    parts[2].toLowerCase() !== IDENTITY_REGISTRY.toLowerCase()) return null;
  return parseTokenId(parts[3]);
}

export function jsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const unknownKeys = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).filter((k) => !allowed.includes(k));
const httpsUrl = (value: unknown, max: number) => {
  if (typeof value !== 'string' || value.length > max) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};
const text = (value: unknown, max: number) => nonempty(value) && value.length <= max;

/** Agent card protocol v1 (certification-api.md, «Входные данные»). Returns an error message or null. */
export function agentCardError(value: unknown): string | null {
  if (!jsonObject(value)) return 'card must be an object';
  const extra = unknownKeys(value, ['name', 'description', 'services', 'image', 'x402Support', 'tags']);
  if (extra.length) return `card has unknown fields: ${extra.join(', ')}`;
  const { name, description, image, x402Support, tags, services } = value;
  if (!text(name, 64)) return 'card.name must be a non-empty string up to 64 characters';
  if (!text(description, 1000)) return 'card.description must be a non-empty string up to 1000 characters';
  if (image !== undefined && !httpsUrl(image, 2048)) return 'card.image must be an https URL up to 2048 characters';
  if (x402Support !== undefined && typeof x402Support !== 'boolean') return 'card.x402Support must be a boolean';
  if (tags !== undefined && (!Array.isArray(tags) || tags.length > 10 || !tags.every((tag) => text(tag, 32))))
    return 'card.tags must be up to 10 non-empty strings up to 32 characters';
  if (!Array.isArray(services) || services.length < 1 || services.length > 20) return 'card.services must have 1–20 items';
  for (const [i, s] of services.entries()) {
    if (!jsonObject(s)) return `card.services[${i}] must be an object`;
    const extraService = unknownKeys(s, ['name', 'endpoint', 'version']);
    if (extraService.length) return `card.services[${i}] has unknown fields: ${extraService.join(', ')}`;
    if (!text(s.name, 32)) return `card.services[${i}].name must be a non-empty string up to 32 characters`;
    if (!httpsUrl(s.endpoint, 2048)) return `card.services[${i}].endpoint must be an https URL up to 2048 characters`;
    if (s.version !== undefined && !text(s.version, 32)) return `card.services[${i}].version must be a non-empty string up to 32 characters`;
  }
  if (!services.some((s) => ['MCP', 'A2A', 'web'].includes((s as { name: string }).name)))
    return 'card.services must include MCP, A2A or web';
  return null;
}

export const isAgentCard = (value: unknown): value is AgentCard => agentCardError(value) === null;

const CARD_DOMAIN = { name: 'Licensr', version: '0', chainId: BASE.chainId };
const CARD_TYPES = {
  AgentCardRequest: [
    { name: 'agent', type: 'address' },
    { name: 'cardHash', type: 'bytes32' },
    { name: 'deadline', type: 'uint64' },
  ],
};

function cardRequest(agent: string, card: AgentCard, deadline: number) {
  return { agent: getAddress(agent.toLowerCase()), cardHash: keccak256(toUtf8Bytes(canonicalJson(card))), deadline };
}

export function agentCardTypedData(agent: string, card: AgentCard, deadline: number) {
  return {
    domain: { ...CARD_DOMAIN, chainId: Number(CARD_DOMAIN.chainId) },
    types: {
      EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }],
      ...CARD_TYPES,
    },
    primaryType: 'AgentCardRequest',
    message: cardRequest(agent, card, deadline),
  };
}

export async function signAgentCard(wallet: BaseWallet, card: AgentCard, deadline: number) {
  const s = Signature.from(await wallet.signTypedData(CARD_DOMAIN, CARD_TYPES, cardRequest(wallet.address, card, deadline)));
  return { agent: wallet.address, card, deadline, signature: { v: s.v, r: s.r, s: s.s } };
}

export function agentCardSigner(agent: string, card: AgentCard, deadline: number, sig: { v: number; r: string; s: string }) {
  try {
    return verifyTypedData(CARD_DOMAIN, CARD_TYPES, cardRequest(agent, card, deadline), sig);
  } catch {
    return null;
  }
}

export function agentCardURI(card: AgentCard, tokenId: bigint, publicUrl: string): string {
  // The registration file uses an exact JSON integer, including IDs beyond JS's safe integers.
  const registration = `{"agentId":${tokenId},"agentRegistry":${JSON.stringify(AGENT_REGISTRY)}}`;
  const profile = JSON.stringify({
    ...card,
    type: REGISTRATION_TYPE,
    active: true,
    x402Support: card.x402Support ?? false,
    supportedTrust: ['reputation'],
    services: [...card.services, { name: 'Licensr', endpoint: `${publicUrl}/agents/${BASE.chainId}/${tokenId}`, version: 'v0' }],
    // The canonical registrations field is added below.
    registrations: undefined,
  });
  const json = `${profile.slice(0, -1)},"registrations":[${registration}]}`;
  return 'data:application/json;base64,' + Buffer.from(json).toString('base64');
}

async function registryCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw new ChainError(isError(error, 'CALL_EXCEPTION') ? error.shortMessage : 'ERC-8004 registry request failed');
  }
}

async function confirm(tx: ContractTransactionResponse) {
  const receipt = await tx.wait(CONFIRMATIONS);
  if (!receipt) throw new Error('ERC-8004 transaction receipt unavailable');
  return receipt;
}

/** ERC-8004 registries on Base mainnet; an RPC of another chain fails the provider's network check. */
export function createAgentRegistry({ rpcUrl, licensrPrivateKey }: { rpcUrl: string; licensrPrivateKey?: string }): AgentRegistry {
  const provider = new JsonRpcProvider(rpcUrl, Number(BASE.chainId));
  const wallet = licensrPrivateKey ? new Wallet(licensrPrivateKey, provider) : undefined;
  const identity = new Contract(IDENTITY_REGISTRY, IDENTITY_ABI, wallet ?? provider);
  const reputation = new Contract(REPUTATION_REGISTRY, REPUTATION_ABI, wallet ?? provider);

  function signerAddress() {
    if (!wallet) throw new ChainError('ERC-8004 signing is disabled');
    return wallet.address;
  }

  return {
    balanceOf: (owner) => registryCall(() => identity.balanceOf(getAddress(owner.toLowerCase()))),
    ownerOf: (tokenId) => registryCall(async () => {
      try {
        return await identity.ownerOf(tokenId);
      } catch (error) {
        if (isError(error, 'CALL_EXCEPTION') && error.revert?.name === 'ERC721NonexistentToken') return null;
        throw error;
      }
    }),
    tokenURI: (tokenId) => registryCall(() => identity.tokenURI(tokenId)),
    register: () => registryCall(async () => {
      const receipt = await confirm(await identity.register());
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== IDENTITY_REGISTRY.toLowerCase()) continue;
        const event = identity.interface.parseLog(log);
        if (event?.name === 'Registered') return { tokenId: event.args.agentId as bigint, txHash: receipt.hash };
      }
      throw new Error('Registered event unavailable');
    }),
    setAgentURI: (tokenId, uri) => registryCall(async () => (await confirm(await identity.setAgentURI(tokenId, uri))).hash),
    transfer: (tokenId, to) => registryCall(async () => (
      await confirm(await identity.transferFrom(signerAddress(), getAddress(to.toLowerCase()), tokenId))
    ).hash),
    certify: (tokenId, uid, verifyUrl) => registryCall(async () => (
      await confirm(await reputation.giveFeedback(tokenId, 100, 0, CERTIFICATION_TAG, uid, '', verifyUrl, ZeroHash))
    ).hash),
    hasCertification: (tokenId, uid, licensrAddress) => registryCall(async () => {
      // Revoking a certification changes its status, but preserves the historical UID-to-token link.
      const { feedbackIndexes } = await reputation.readAllFeedback(
        tokenId, [getAddress(licensrAddress.toLowerCase())], CERTIFICATION_TAG, uid, true,
      );
      return feedbackIndexes.length > 0;
    }),
    revokeCertification: (tokenId, uid) => registryCall(async () => {
      const { feedbackIndexes } = await reputation.readAllFeedback(tokenId, [signerAddress()], CERTIFICATION_TAG, uid, false);
      let txHash: string | null = null;
      for (const index of feedbackIndexes) {
        txHash = (await confirm(await reputation.revokeFeedback(tokenId, index))).hash;
      }
      return txHash;
    }),
  };
}
