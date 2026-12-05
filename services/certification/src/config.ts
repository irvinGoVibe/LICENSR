import { Wallet, isAddress } from 'ethers';
import { erc8021Suffix } from './builder-code.js';

export interface SchemaUids {
  accreditation: string;
  master: string;
  agent: string;
  /** STORY-0010 schemas: optional, the service starts without them. */
  receiptBatch?: string;
  certificateStats?: string;
  issuerStats?: string;
}

/** Runtime settings the API needs (no secrets except adminToken). */
export interface AppConfig {
  adminToken: string;
  /** Trusted Licensr address: the only valid attester of an accreditation. */
  licensrAddress: string;
  schemaUids: SchemaUids;
  publicUrl?: string;
  /** Base network of the EAS writes: 8453 (mainnet) or 84532 (Sepolia). */
  chainId?: bigint;
  /** STORY-0010: acceptor addresses allowed to sign receipts, lowercase. */
  receiptAcceptors?: string[];
  /** STORY-0010: receipt epoch length in seconds. */
  receiptEpochSeconds?: number;
}

export interface EnvConfig extends AppConfig {
  publicUrl: string;
  rpcUrl: string;
  easAddress: string;
  licensrPrivateKey: string;
  chainId: bigint;
  /** ERC-8021 builder code appended to every Licensr transaction; undefined → no suffix. */
  builderCode?: string;
  receiptAcceptors: string[];
  receiptEpochSeconds: number;
}

/** Defaults for Base mainnet — see internal/wiki/architecture/contracts/eas-schemas.md */
export const BASE = {
  chainId: 8453n,
  rpcUrl: 'https://mainnet.base.org',
  easAddress: '0x4200000000000000000000000000000000000021',
  schemaRegistryAddress: '0x4200000000000000000000000000000000000020',
};
/** Base Sepolia: EAS and SchemaRegistry are the same OP Stack predeploys (eas-contracts README, EAS v1.2.0). */
export const BASE_SEPOLIA: typeof BASE = {
  chainId: 84532n,
  rpcUrl: 'https://sepolia.base.org',
  easAddress: '0x4200000000000000000000000000000000000021',
  schemaRegistryAddress: '0x4200000000000000000000000000000000000020',
};
export const DEFAULT_PUBLIC_URL = 'https://licensr-certification.vercel.app';
export const DEFAULT_RECEIPT_EPOCH_SECONDS = 3600;

export function requireEnv(name: string, env: NodeJS.ProcessEnv = process.env): string {
  const v = env[name];
  if (!v) throw new Error(`Missing env ${name} (see services/certification/.env.example)`);
  return v;
}

/**
 * Private key from an env variable: trimmed, 64 hex with or without `0x` (as ethers accepts), a valid secp256k1
 * scalar; returned with `0x`. Errors name the variable only; ethers would otherwise echo the raw value
 * (e.g. with a trailing newline).
 */
export function requirePrivateKey(name: string, env: NodeJS.ProcessEnv = process.env): string {
  const raw = requireEnv(name, env).trim();
  if (!/^(0x)?[0-9a-fA-F]{64}$/.test(raw)) throw new Error(`${name} must be 64 hex characters, optionally prefixed with 0x`);
  const key = raw.startsWith('0x') ? raw : `0x${raw}`;
  try {
    new Wallet(key);
  } catch {
    throw new Error(`${name} is not a valid secp256k1 private key`);
  }
  return key;
}

/** Network preset chosen by CHAIN_ID (default 8453). RPC_URL / EAS_ADDRESS override its addresses. */
export function baseNetwork(env: NodeJS.ProcessEnv = process.env): typeof BASE {
  const id = env.CHAIN_ID?.trim() || String(BASE.chainId);
  const network = [BASE, BASE_SEPOLIA].find((n) => String(n.chainId) === id);
  if (!network) throw new Error(`Unsupported CHAIN_ID ${id}: expected 8453 (Base) or 84532 (Base Sepolia)`);
  return network;
}

/** ERC-8021 builder code from BUILDER_CODE; empty → none. Throws if ERC-8021 cannot carry it. */
export function loadBuilderCode(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const code = env.BUILDER_CODE?.trim();
  if (!code) return undefined;
  erc8021Suffix([code]);
  return code;
}

function optionalUid(name: string, env: NodeJS.ProcessEnv): string | undefined {
  const v = env[name]?.trim();
  if (!v) return undefined;
  if (!/^0x[0-9a-fA-F]{64}$/.test(v)) throw new Error(`${name} must be a bytes32 schema UID`);
  return v.toLowerCase();
}

function addressList(name: string, env: NodeJS.ProcessEnv): string[] {
  const items = (env[name] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const bad = items.find((a) => !isAddress(a));
  if (bad) throw new Error(`${name} has an invalid address: ${bad}`);
  return [...new Set(items.map((a) => a.toLowerCase()))];
}

function positiveInteger(name: string, env: NodeJS.ProcessEnv, fallback: number): number {
  const v = env[name]?.trim();
  if (!v) return fallback;
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`${name} must be a positive integer`);
  return n;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): EnvConfig {
  const licensrPrivateKey = requirePrivateKey('LICENSR_PRIVATE_KEY', env);
  const network = baseNetwork(env);
  return {
    chainId: network.chainId,
    rpcUrl: env.RPC_URL || network.rpcUrl,
    easAddress: env.EAS_ADDRESS || network.easAddress,
    licensrPrivateKey,
    licensrAddress: new Wallet(licensrPrivateKey).address,
    adminToken: requireEnv('ADMIN_TOKEN', env),
    publicUrl: env.PUBLIC_URL || DEFAULT_PUBLIC_URL,
    builderCode: loadBuilderCode(env),
    schemaUids: {
      accreditation: requireEnv('SCHEMA_UID_ACCREDITATION', env).toLowerCase(),
      master: requireEnv('SCHEMA_UID_MASTER', env).toLowerCase(),
      agent: requireEnv('SCHEMA_UID_AGENT', env).toLowerCase(),
      receiptBatch: optionalUid('SCHEMA_UID_RECEIPT_BATCH', env),
      certificateStats: optionalUid('SCHEMA_UID_CERTIFICATE_STATS', env),
      issuerStats: optionalUid('SCHEMA_UID_ISSUER_STATS', env),
    },
    receiptAcceptors: addressList('RECEIPT_ACCEPTORS', env),
    receiptEpochSeconds: positiveInteger('RECEIPT_EPOCH_SECONDS', env, DEFAULT_RECEIPT_EPOCH_SECONDS),
  };
}
