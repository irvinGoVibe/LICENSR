import 'dotenv/config';
import type { Hono } from 'hono';
import { createApp } from './api.js';
import { loadConfig } from './config.js';
import { createEasChain } from './eas.js';
import { loadSpendRelay, mountSpend, spendEnabled } from './spend.js';
import { mountStand } from './stand.js';

// Entry point: Vercel Functions (Hono zero-config, default export) and local server.
const config = loadConfig();
const chain = createEasChain({ rpcUrl: config.rpcUrl, easAddress: config.easAddress, privateKey: config.licensrPrivateKey });
const app: Hono = createApp({ config, chain });

// Demo stand (/stand) — only when its demo keys are configured.
const { STAND_ISSUER_KEY, STAND_HOLDER_KEY } = process.env;
if (STAND_ISSUER_KEY && STAND_HOLDER_KEY)
  mountStand(app, { config, chain, issuerKey: STAND_ISSUER_KEY, holderKey: STAND_HOLDER_KEY });

// Spend module relay (POST /modules/spend/submit) — only when MODULE_BROADCASTER_KEY and SPEND_GUARD_ADDRESS are set.
if (spendEnabled()) mountSpend(app, () => loadSpendRelay());

export default app;
