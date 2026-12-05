import 'dotenv/config';
import type { Hono } from 'hono';
import { createApp } from './api.js';
import { loadConfig } from './config.js';
import { createEasChain } from './eas.js';
import { mountStand } from './stand.js';
import { blobStore } from './manifest-store.js';

// Entry point: Vercel Functions (Hono zero-config, default export) and local server.
const config = loadConfig();
const chain = createEasChain({ rpcUrl: config.rpcUrl, easAddress: config.easAddress, privateKey: config.licensrPrivateKey });
const app: Hono = createApp({
  config, chain,
  manifestStores: {
    private: blobStore('private', process.env.PRIVATE_MANIFEST_BLOB_TOKEN),
    public: blobStore('public', process.env.BLOB_READ_WRITE_TOKEN),
  },
  cronSecret: process.env.CRON_SECRET,
});

// Demo stand (/stand) — only when its demo keys are configured.
const { STAND_ISSUER_KEY, STAND_HOLDER_KEY } = process.env;
if (STAND_ISSUER_KEY && STAND_HOLDER_KEY)
  mountStand(app, { config, chain, issuerKey: STAND_ISSUER_KEY, holderKey: STAND_HOLDER_KEY });

export default app;
