import { Wallet, isAddress } from 'ethers';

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
  /** STORY-0010: acceptor addresses allowed to sign receipts, lowercase. */
  receiptAcceptors?: string[];
  /** Allowlisted acceptor:certificateUid pairs for internally observed outcomes. */
  receiptInternalBindings?: string[];
  /** Allowlisted acceptor:accreditationUid pairs for internally observed outcomes. */
  receiptInternalAccreditations?: string[];
  /** STORY-0010: receipt epoch length in seconds. */
  receiptEpochSeconds?: number;
}

export interface RuntimeConfig extends AppConfig {
  publicUrl: string;
  rpcUrl: string;
  easAddress: string;
  receiptAcceptors: string[];
  receiptEpochSeconds: number;
}

export interface EnvConfig extends RuntimeConfig {
  licensrPrivateKey: string;
  receiptInternalBindings: string[];
  receiptInternalAccreditations: string[];
}

/** Base mainnet: the only network of the service — see internal/wiki/architecture/contracts/eas-schemas.md */
export const BASE = {
  chainId: 8453n,
  rpcUrl: 'https://mainnet.base.org',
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

function internalReceiptPairs(name: string, env: NodeJS.ProcessEnv, acceptors: string[]): string[] {
  const pairs = (env[name] ?? '').split(',').map((pair) => pair.trim().toLowerCase()).filter(Boolean);
  if (pairs.some((pair) => !/^0x[0-9a-f]{40}:0x[0-9a-f]{64}$/.test(pair)
    || !acceptors.includes(pair.split(':')[0]))) {
    throw new Error(`${name} requires address:UID pairs with allowlisted addresses`);
  }
  return [...new Set(pairs)];
}

function loadRuntimeConfig(env: NodeJS.ProcessEnv, licensrAddress: string, adminToken: string): RuntimeConfig {
  return {
    rpcUrl: env.RPC_URL || BASE.rpcUrl,
    easAddress: env.EAS_ADDRESS || BASE.easAddress,
    licensrAddress,
    adminToken,
    publicUrl: env.PUBLIC_URL || DEFAULT_PUBLIC_URL,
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

export function loadConfig(env: NodeJS.ProcessEnv = process.env): EnvConfig {
  const licensrPrivateKey = requirePrivateKey('LICENSR_PRIVATE_KEY', env);
  const runtime = loadRuntimeConfig(env, new Wallet(licensrPrivateKey).address, requireEnv('ADMIN_TOKEN', env));
  return {
    ...runtime,
    licensrPrivateKey,
    receiptInternalBindings: internalReceiptPairs('RECEIPT_INTERNAL_BINDINGS', env, runtime.receiptAcceptors),
    receiptInternalAccreditations: internalReceiptPairs('RECEIPT_INTERNAL_ACCREDITATIONS', env, runtime.receiptAcceptors),
  };
}

export function loadReadOnlyConfig(env: NodeJS.ProcessEnv): RuntimeConfig {
  const attester = requireEnv('LICENSR_ATTESTER', env).trim();
  if (!isAddress(attester)) throw new Error('LICENSR_ATTESTER must be an Ethereum address');
  return loadRuntimeConfig(env, attester, '');
}
