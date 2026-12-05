import { EAS } from '../src/sdk.js';
import { JsonRpcProvider, Wallet, type BaseWallet } from 'ethers';
import { BASE, requireEnv, type SchemaUids } from '../src/config.js';
import type { SignCtx } from '../src/issuer.js';

export function schemaUidsFromEnv(): SchemaUids {
  return {
    accreditation: requireEnv('SCHEMA_UID_ACCREDITATION').toLowerCase(),
    master: requireEnv('SCHEMA_UID_MASTER').toLowerCase(),
    agent: requireEnv('SCHEMA_UID_AGENT').toLowerCase(),
  };
}

/** Throws unless the RPC reports Base mainnet; asked before any read used for an issuer signature. */
export async function assertBaseMainnet(provider: JsonRpcProvider): Promise<void> {
  const chainId = BigInt(await provider.send('eth_chainId', []));
  if (chainId !== BASE.chainId)
    throw new Error(`RPC_URL is on chain ${chainId}, expected Base mainnet ${BASE.chainId}; refusing to sign`);
}

/**
 * Read-only EAS access for the issuer: nonce and EIP-712 domain. The issuer needs no ETH.
 * The provider is bound to Base mainnet and the RPC chain is checked first, so the issuer never signs a
 * delegation whose EIP-712 domain names another chain.
 */
export function issuerSigner(wallet: BaseWallet) {
  const provider = new JsonRpcProvider(process.env.RPC_URL || BASE.rpcUrl, Number(BASE.chainId));
  const eas = new EAS(process.env.EAS_ADDRESS || BASE.easAddress);
  eas.connect(provider);
  const schemaUids = schemaUidsFromEnv();
  return async (ttlSeconds = 3600): Promise<SignCtx> => {
    await assertBaseMainnet(provider);
    const delegated = await eas.getDelegated();
    if (BigInt(delegated.config.chainId) !== BASE.chainId)
      throw new Error(`EAS EIP-712 domain is on chain ${delegated.config.chainId}, expected Base mainnet ${BASE.chainId}; refusing to sign`);
    return {
      delegated,
      wallet,
      nonce: await eas.getNonce(wallet.address),
      deadline: Math.floor(Date.now() / 1000) + ttlSeconds,
      schemaUids,
    };
  };
}
