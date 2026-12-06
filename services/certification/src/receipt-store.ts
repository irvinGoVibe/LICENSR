import { get, put } from '@vercel/blob';
import type { ObjectStore } from './manifest-store.js';

export class ReceiptStoreUnavailable extends Error {
  constructor(message = 'Receipt storage is unavailable', options?: ErrorOptions) {
    super(message, options);
    this.name = 'ReceiptStoreUnavailable';
  }
}

/** Create once and return the bytes at the permanent URL, including on retries. */
export type PublishEpochFile = (path: string, bytes: Uint8Array) => Promise<{ dataUri: string; bytes: Uint8Array }>;

export interface ReceiptStores {
  private: ObjectStore;
  publishEpochFile: PublishEpochFile;
}

export function blobEpochPublisher(token: string): PublishEpochFile {
  return async (path, bytes) => {
    try {
      const blob = await put(path, Buffer.from(bytes), {
        access: 'public', token, allowOverwrite: false, addRandomSuffix: false,
        contentType: 'application/gzip', abortSignal: AbortSignal.timeout(10_000),
      });
      return { dataUri: blob.url, bytes };
    } catch {
      // An earlier attempt may have uploaded the file before losing its reply.
      const existing = await get(path, {
        access: 'public', token, useCache: false, abortSignal: AbortSignal.timeout(10_000),
      });
      if (existing?.statusCode === 200) {
        const content = new Uint8Array(await new Response(existing.stream).arrayBuffer());
        return { dataUri: existing.blob.url, bytes: content };
      }
      throw new ReceiptStoreUnavailable('The epoch file could not be stored at its permanent URL');
    }
  };
}

async function storage<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ReceiptStoreUnavailable) throw error;
    throw new ReceiptStoreUnavailable(undefined, { cause: error });
  }
}

export function receiptStore(stores: ReceiptStores, chainId: number) {
  const base = `receipts/${chainId}/`;
  return {
    read: <T>(path: string) => storage(async (): Promise<T | null> => {
      const value = await stores.private.read(base + path);
      return value === null ? null : JSON.parse(value) as T;
    }),
    create: <T>(path: string, value: T) => storage(async (): Promise<T> => {
      const winner = await stores.private.create(base + path, JSON.stringify(value));
      return JSON.parse(winner) as T;
    }),
    remove: (path: string) => storage(() => stores.private.remove(base + path)),
    paths: (prefix: string) => storage(async () => {
      const paths: string[] = [];
      for await (const path of stores.private.paths(base + prefix)) paths.push(path.slice(base.length));
      return paths;
    }),
    publishEpochFile: (name: string, bytes: Uint8Array) =>
      storage(() => stores.publishEpochFile(base + 'epochs/' + name, bytes)),
  };
}
