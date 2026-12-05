import { lookup } from 'node:dns';
import { get } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { jsonObject } from './erc8004.js';

const MAX_CARD_BYTES = 256 * 1024;
const privateAddresses = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) privateAddresses.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) privateAddresses.addSubnet(address, prefix, 'ipv6');
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');

function publicAddress(address: string, family: number): boolean {
  if (family === 4) return !privateAddresses.check(address, 'ipv4');
  return family === 6 && globalIpv6.check(address, 'ipv6') && !privateAddresses.check(address, 'ipv6');
}

// tokenURI can be edited by any owner. Filter the addresses used by the connection itself
// and reject redirects so this public API cannot make requests to private services.
function downloadCard(url: URL): Promise<string | null> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const family = isIP(host);
  if (url.username || url.password || (family && !publicAddress(host, family))) return Promise.resolve(null);

  return new Promise((resolve) => {
    const req = get(url, {
      agent: false,
      signal: AbortSignal.timeout(2500),
      lookup: (hostname, options, callback) => {
        lookup(hostname, { all: true, family: options.family }, (error, addresses) => {
          const allowed = (addresses ?? []).filter(({ address, family }) => publicAddress(address, family));
          if (error || !allowed.length) {
            callback(error ?? new Error('Card host has no public address'), '', 0);
          } else if (options.all) {
            callback(null, allowed);
          } else {
            callback(null, allowed[0].address, allowed[0].family);
          }
        });
      },
    }, (res) => {
      if (res.statusCode !== 200) {
        res.destroy();
        resolve(null);
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_CARD_BYTES) {
          res.destroy();
          resolve(null);
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', () => resolve(null));
    });
    req.on('error', () => resolve(null));
  });
}

export async function readCardMetadata(uri: string): Promise<Record<string, unknown> | null> {
  try {
    let body: string | null = null;
    const data = /^data:application\/json(;base64)?,(.*)$/is.exec(uri);
    if (data && data[2].length <= MAX_CARD_BYTES * 3) {
      body = data[1] ? Buffer.from(data[2], 'base64').toString('utf8') : decodeURIComponent(data[2]);
    } else if (uri.startsWith('https:')) {
      body = await downloadCard(new URL(uri));
    }
    if (body === null || Buffer.byteLength(body) > MAX_CARD_BYTES) return null;
    const value: unknown = JSON.parse(body);
    return jsonObject(value) ? value : null;
  } catch {
    return null;
  }
}
