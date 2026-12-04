import 'dotenv/config';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createEasChain } from './eas.js';

// Entry point: Vercel Functions (Hono zero-config, default export) and local server.
const config = loadConfig();
const app = createApp({
  config,
  chain: createEasChain({ rpcUrl: config.rpcUrl, easAddress: config.easAddress, privateKey: config.licensrPrivateKey }),
});

export default app;
