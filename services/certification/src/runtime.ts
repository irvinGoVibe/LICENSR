import { Hono } from 'hono';
import { createApp } from './api.js';
import { loadConfig, loadReadOnlyConfig } from './config.js';
import { createEasChain } from './eas.js';
import { loadSpendRelay, mountSpend, spendEnabled } from './spend.js';
import { mountStand } from './stand.js';
import { STAND_PAGE } from './stand-page.js';
import { blobStore, publicBlobReader } from './manifest-store.js';
import { createEnsNames } from './ens.js';
import { createAgentRegistry } from './erc8004.js';
import { createReceiptService } from './receipt-service.js';
import { blobEpochPublisher } from './receipt-store.js';
import { loadAx1Assessment } from './ax1-assessment-runtime.js';

export function createCertificationApp(env: NodeJS.ProcessEnv): Hono {
  const config = loadConfig(env);
  const chain = createEasChain({ rpcUrl: config.rpcUrl, easAddress: config.easAddress, privateKey: config.licensrPrivateKey });
  const { ETH_RPC_URL, ENS_PARENT_NAME, ENS_WRITES_ENABLED } = env;
  const ens = ETH_RPC_URL ? createEnsNames({
    rpcUrl: ETH_RPC_URL,
    parent: ENS_PARENT_NAME || 'licensr.eth',
    owner: config.licensrAddress,
    privateKey: ENS_WRITES_ENABLED === 'true' ? config.licensrPrivateKey : undefined,
  }) : undefined;
  const { PRIVATE_MANIFEST_READ_WRITE_TOKEN, BLOB_READ_WRITE_TOKEN } = env;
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
    cronSecret: env.CRON_SECRET,
    ax1Assessment: PRIVATE_MANIFEST_READ_WRITE_TOKEN && BLOB_READ_WRITE_TOKEN
      ? loadAx1Assessment(env, config, chain) : undefined,
  });

  // Demo stand (/stand) — only when its demo keys are configured.
  const { STAND_ISSUER_KEY, STAND_HOLDER_KEY } = env;
  if (STAND_ISSUER_KEY && STAND_HOLDER_KEY)
    mountStand(app, { config, chain, issuerKey: STAND_ISSUER_KEY, holderKey: STAND_HOLDER_KEY });

  // Spend module relay (POST /modules/spend/submit) — only when MODULE_BROADCASTER_KEY and SPEND_GUARD_ADDRESS are set.
  if (spendEnabled(env)) mountSpend(app, () => loadSpendRelay(env));

  return app;
}

export function createReadOnlyCertificationApp(env: NodeJS.ProcessEnv): Hono {
  const config = loadReadOnlyConfig(env);
  const chain = createEasChain(config);
  const ens = env.ETH_RPC_URL ? createEnsNames({
    rpcUrl: env.ETH_RPC_URL,
    parent: env.ENS_PARENT_NAME || 'licensr.eth',
    owner: config.licensrAddress,
  }) : undefined;
  const app = createApp({
    config, chain, ens, agentRegistry: createAgentRegistry(config),
    manifestStores: {
      private: blobStore('private', undefined),
      public: env.CERTIFICATION_PUBLIC_BLOB_URL
        ? publicBlobReader(env.CERTIFICATION_PUBLIC_BLOB_URL)
        : blobStore('public', undefined),
    },
  });
  const preview = new Hono();
  preview.get('/stand', (c) => c.html(STAND_PAGE.replace(
    '<form class="signin" id="signin-form">',
    '<p class="sub">Read-only preview. <a href="/verify">Verify an existing certificate</a>.</p>' +
      '<form class="signin" id="signin-form" style="display:none" inert>',
  )));
  preview.all('*', (c) => {
    const path = c.req.path;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) || path.startsWith('/internal/') || path.startsWith('/stand/')) {
      return c.json({ error: { code: 'read_only', message: 'Certificate operations are disabled in this preview' } }, 403);
    }
    return app.fetch(c.req.raw);
  });
  return preview;
}
