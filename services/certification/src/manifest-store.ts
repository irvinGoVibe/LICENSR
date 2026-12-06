import { del, get, list, put } from '@vercel/blob';

export class ManifestStoreError extends Error {}

export interface ObjectStore {
  read(path: string): Promise<string | null>;
  /** Create once and return the value that won a concurrent write. */
  create(path: string, value: string): Promise<string>;
  remove(path: string): Promise<void>;
  paths(prefix: string): AsyncIterable<string>;
}

export interface ManifestStores {
  private: ObjectStore;
  public: ObjectStore;
}

export const publishedManifestPath = (digest: string) => `manifests/${digest.toLowerCase()}.json`;

export function publicBlobReader(origin: string): ObjectStore {
  const base = new URL(origin);
  if (base.protocol !== 'https:' || base.href !== `${base.origin}/`)
    throw new Error('CERTIFICATION_PUBLIC_BLOB_URL must be an HTTPS origin');

  function readOnly(): never {
    throw new ManifestStoreError('The public manifest store is read-only');
  }

  return {
    async read(path) {
      try {
        const url = new URL(base);
        url.pathname = path;
        const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5_000) });
        if (response.status === 404) return null;
        if (response.ok) return await response.text();
      } catch {
        // Keep the storage endpoint out of the API response.
      }
      throw new ManifestStoreError('The public manifest store cannot be read');
    },
    async create() { return readOnly(); },
    async remove() { return readOnly(); },
    async *paths() { readOnly(); },
  };
}

export function blobStore(access: 'private' | 'public', token: string | undefined): ObjectStore {
  function credentials() {
    if (!token) throw new ManifestStoreError(`The ${access} manifest store is not configured`);
    return token;
  }

  async function read(path: string) {
    try {
      const result = await get(path, { access, token: credentials(), useCache: false, abortSignal: AbortSignal.timeout(5_000) });
      return result?.statusCode === 200 ? await new Response(result.stream).text() : null;
    } catch {
      throw new ManifestStoreError(`The ${access} manifest store cannot be read`);
    }
  }

  return {
    read,
    async create(path, value) {
      try {
        await put(path, value, {
          access, token: credentials(), allowOverwrite: false, addRandomSuffix: false,
          contentType: 'application/json', abortSignal: AbortSignal.timeout(5_000),
        });
        return value;
      } catch {
        // This also handles an upload whose response was lost.
        const existing = await read(path);
        if (existing !== null) return existing;
        throw new ManifestStoreError(`The ${access} manifest store cannot be written`);
      }
    },
    async remove(path) {
      try {
        await del(path, { token: credentials(), abortSignal: AbortSignal.timeout(5_000) });
      } catch {
        throw new ManifestStoreError('The pending publication could not be cleared');
      }
    },
    async *paths(prefix) {
      try {
        let cursor: string | undefined;
        do {
          const page = await list({ prefix, cursor, limit: 50, token: credentials(), abortSignal: AbortSignal.timeout(5_000) });
          for (const blob of page.blobs) yield blob.pathname;
          cursor = page.hasMore ? page.cursor : undefined;
        } while (cursor);
      } catch {
        throw new ManifestStoreError('Pending manifest publications could not be listed');
      }
    },
  };
}
