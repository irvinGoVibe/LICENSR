import { Wallet } from 'ethers';

export interface SchemaUids {
  accreditation: string;
  master: string;
  agent: string;
}

/** Runtime settings the API needs (no secrets except adminToken). */
export interface AppConfig {
  adminToken: string;
  /** Trusted Licensr address: the only valid attester of an accreditation. */
  licensrAddress: string;
  schemaUids: SchemaUids;
  publicUrl?: string;
}

export interface EnvConfig extends AppConfig {
  publicUrl: string;
  rpcUrl: string;
  easAddress: string;
  licensrPrivateKey: string;
}

/** Defaults for Base mainnet — see internal/wiki/architecture/contracts/eas-schemas.md */
export const BASE = {
  chainId: 8453n,
  rpcUrl: 'https://mainnet.base.org',
  easAddress: '0x4200000000000000000000000000000000000021',
  schemaRegistryAddress: '0x4200000000000000000000000000000000000020',
};
export const DEFAULT_PUBLIC_URL = 'https://licensr-certification.vercel.app';

export function requireEnv(name: string, env: NodeJS.ProcessEnv = process.env): string {
  const v = env[name];
  if (!v) throw new Error(`Missing env ${name} (see services/certification/.env.example)`);
  return v;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): EnvConfig {
  const licensrPrivateKey = requireEnv('LICENSR_PRIVATE_KEY', env);
  return {
    rpcUrl: env.RPC_URL || BASE.rpcUrl,
    easAddress: env.EAS_ADDRESS || BASE.easAddress,
    licensrPrivateKey,
    licensrAddress: new Wallet(licensrPrivateKey).address,
    adminToken: requireEnv('ADMIN_TOKEN', env),
    publicUrl: env.PUBLIC_URL || DEFAULT_PUBLIC_URL,
    schemaUids: {
      accreditation: requireEnv('SCHEMA_UID_ACCREDITATION', env).toLowerCase(),
      master: requireEnv('SCHEMA_UID_MASTER', env).toLowerCase(),
      agent: requireEnv('SCHEMA_UID_AGENT', env).toLowerCase(),
    },
  };
}
