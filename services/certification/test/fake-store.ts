import { ManifestStoreError, type ObjectStore } from '../src/manifest-store.js';

export class FakeObjectStore implements ObjectStore {
  readonly entries = new Map<string, string>();
  readUnavailable = false;
  writeUnavailable = false;

  async read(path: string) {
    if (this.readUnavailable) throw new ManifestStoreError('test read failure');
    return this.entries.get(path) ?? null;
  }

  async create(path: string, value: string) {
    if (this.writeUnavailable) throw new ManifestStoreError('test write failure');
    const previous = this.entries.get(path);
    if (previous !== undefined) return previous;
    this.entries.set(path, value);
    return value;
  }

  async remove(path: string) {
    this.entries.delete(path);
  }

  async *paths(prefix: string) {
    for (const path of [...this.entries.keys()]) if (path.startsWith(prefix)) yield path;
  }
}

export const fakeStores = () => ({ private: new FakeObjectStore(), public: new FakeObjectStore() });
