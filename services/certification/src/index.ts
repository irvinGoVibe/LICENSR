import 'dotenv/config';
import type { Hono } from 'hono';
import { createApp } from './api.js';
import { loadConfig } from './config.js';
import { createEasChain } from './eas.js';
import { loadSpendRelay, mountSpend, spendEnabled } from './spend.js';
import { mountStand } from './stand.js';
import { blobStore } from './manifest-store.js';
import { createEnsNames } from './ens.js';
import { createAgentRegistry } from './erc8004.js';
import { createReceiptService } from './receipt-service.js';
import { blobEpochPublisher } from './receipt-store.js';

// Entry point: Vercel Functions (Hono zero-config, default export) and local server.
const config = loadConfig();
const chain = createEasChain({
  rpcUrl: config.rpcUrl, easAddress: config.easAddress, privateKey: config.licensrPrivateKey,
  chainId: config.chainId, builderCode: config.builderCode,
});
const { ETH_RPC_URL, ENS_PARENT_NAME, ENS_WRITES_ENABLED } = process.env;
const ens = ETH_RPC_URL ? createEnsNames({
  rpcUrl: ETH_RPC_URL,
  parent: ENS_PARENT_NAME || 'licensr.eth',
  owner: config.licensrAddress,
  privateKey: ENS_WRITES_ENABLED === 'true' ? config.licensrPrivateKey : undefined,
  builderCode: config.builderCode,
  // ENS writes only for Base mainnet UIDs; on another CHAIN_ID the names are read-only (API answers ens_unavailable).
  baseChainId: config.chainId,
}) : undefined;
const { PRIVATE_MANIFEST_READ_WRITE_TOKEN, BLOB_READ_WRITE_TOKEN } = process.env;
const manifestStores = {
  private: blobStore('private', PRIVATE_MANIFEST_READ_WRITE_TOKEN),
  public: blobStore('public', BLOB_READ_WRITE_TOKEN),
};
const receipts = config.schemaUids.receiptBatch && PRIVATE_MANIFEST_READ_WRITE_TOKEN && BLOB_READ_WRITE_TOKEN
  ? createReceiptService({
    config, chain, stores: {
      private: manifestStores.private, publishEpochFile: blobEpochPublisher(BLOB_READ_WRITE_TOKEN),
    },
  })
  : undefined;
const app: Hono = createApp({
  config, chain, ens, agentRegistry: createAgentRegistry(config), manifestStores, receipts,
  cronSecret: process.env.CRON_SECRET,
});

// Demo stand (/stand) — only when its demo keys are configured.
const { STAND_ISSUER_KEY, STAND_HOLDER_KEY } = process.env;
if (STAND_ISSUER_KEY && STAND_HOLDER_KEY)
  mountStand(app, { config, chain, issuerKey: STAND_ISSUER_KEY, holderKey: STAND_HOLDER_KEY });

// Spend module relay (POST /modules/spend/submit) — only when MODULE_BROADCASTER_KEY and SPEND_GUARD_ADDRESS are set.
if (spendEnabled()) mountSpend(app, () => loadSpendRelay());

export default app;
