import { EAS } from '../src/sdk.js';
import { JsonRpcProvider, Wallet, type BaseWallet } from 'ethers';
import { BASE_SEPOLIA, requireEnv, type SchemaUids } from '../src/config.js';
import type { SignCtx } from '../src/issuer.js';

export function schemaUidsFromEnv(): SchemaUids {
  return {
    accreditation: requireEnv('SCHEMA_UID_ACCREDITATION').toLowerCase(),
    master: requireEnv('SCHEMA_UID_MASTER').toLowerCase(),
    agent: requireEnv('SCHEMA_UID_AGENT').toLowerCase(),
  };
}

/** Read-only EAS access for the issuer: nonce and EIP-712 domain. The issuer needs no ETH. */
export function issuerSigner(wallet: BaseWallet) {
  const eas = new EAS(process.env.EAS_ADDRESS || BASE_SEPOLIA.easAddress);
  eas.connect(new JsonRpcProvider(process.env.RPC_URL || BASE_SEPOLIA.rpcUrl));
  const schemaUids = schemaUidsFromEnv();
  return async (ttlSeconds = 3600): Promise<SignCtx> => ({
    delegated: await eas.getDelegated(),
    wallet,
    nonce: await eas.getNonce(wallet.address),
    deadline: Math.floor(Date.now() / 1000) + ttlSeconds,
    schemaUids,
  });
}
