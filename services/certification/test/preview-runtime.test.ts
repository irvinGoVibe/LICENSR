import { afterEach, describe, expect, it, vi } from 'vitest';
import { digestManifestText } from '../src/manifest.js';
import { createReadOnlyCertificationApp } from '../src/runtime.js';

const env = {
  LICENSR_ATTESTER: `0x${'1'.repeat(40)}`,
  SCHEMA_UID_ACCREDITATION: `0x${'1'.repeat(64)}`,
  SCHEMA_UID_MASTER: `0x${'2'.repeat(64)}`,
  SCHEMA_UID_AGENT: `0x${'3'.repeat(64)}`,
  CERTIFICATION_PUBLIC_BLOB_URL: 'https://public-blob.example',
  CRON_SECRET: 'preview-test-cron',
};

afterEach(() => vi.unstubAllGlobals());

describe('read-only certification preview', () => {
  it('serves Verify and the read-only stand without signing or storage credentials', async () => {
    const app = createReadOnlyCertificationApp(env);
    expect((await app.request('/verify')).status).toBe(200);
    expect(await (await app.request('/stand')).text()).toContain('Read-only preview');
  });

  it.each([
    ['POST', '/accreditations'], ['PUT', '/master-certificates/example/manifest-profile'],
    ['POST', '/receipts'], ['GET', '/stand/info'],
    ['GET', '/internal/manifest-publication/retry'], ['HEAD', '/internal/receipts/epoch'],
  ])('blocks %s %s even with an authorization header', async (method, path) => {
    const app = createReadOnlyCertificationApp(env);
    const response = await app.request(path, { method, headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
    expect(response.status).toBe(403);
  });

  it('serves the public Blob bytes only if they match the requested manifest digest', async () => {
    const body = '{"version":0}';
    const digest = digestManifestText(body);
    const fetchBlob = vi.fn().mockResolvedValueOnce(new Response(body)).mockResolvedValueOnce(new Response('{}'));
    vi.stubGlobal('fetch', fetchBlob);
    const app = createReadOnlyCertificationApp(env);

    expect(await (await app.request(`/manifests/${digest}`)).text()).toBe(body);
    expect(fetchBlob.mock.calls[0][0].href).toBe(`${env.CERTIFICATION_PUBLIC_BLOB_URL}/manifests/${digest}.json`);
    expect((await app.request(`/manifests/${digest}`)).status).toBe(502);
  });
});
