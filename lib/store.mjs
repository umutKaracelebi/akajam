/**
 * Geçici depolama (yükleme parçaları, iş durumu, hız sınırı sayaçları).
 * Netlify'da Netlify Blobs; testte / yerel sunucuda bellek içi depo.
 */

export class MemoryStore {
  constructor() {
    this.map = new Map();
  }
  async getJSON(key) {
    const value = this.map.get(key);
    return value === undefined ? null : JSON.parse(value);
  }
  async setJSON(key, value) {
    this.map.set(key, JSON.stringify(value));
  }
  async getBytes(key) {
    const value = this.map.get(key);
    return value === undefined ? null : Buffer.from(value);
  }
  async setBytes(key, bytes) {
    this.map.set(key, Buffer.from(bytes));
  }
  async delete(key) {
    this.map.delete(key);
  }
  async list(prefix) {
    return [...this.map.keys()].filter((key) => key.startsWith(prefix));
  }
}

class BlobsStore {
  constructor(store) {
    this.store = store;
  }
  async getJSON(key) {
    return (await this.store.get(key, { type: "json" })) ?? null;
  }
  async setJSON(key, value) {
    await this.store.setJSON(key, value);
  }
  async getBytes(key) {
    const value = await this.store.get(key, { type: "arrayBuffer" });
    return value ? Buffer.from(value) : null;
  }
  async setBytes(key, bytes) {
    const buf = Buffer.from(bytes);
    await this.store.set(key, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  }
  async delete(key) {
    await this.store.delete(key);
  }
  async list(prefix) {
    const { blobs } = await this.store.list({ prefix });
    return blobs.map((b) => b.key);
  }
}

let cached;
export async function getStore() {
  if (globalThis.__akajamStore) return globalThis.__akajamStore;
  if (!cached) {
    const { getStore: getBlobStore } = await import("@netlify/blobs");
    cached = new BlobsStore(getBlobStore({ name: "akajam-teslim", consistency: "strong" }));
  }
  return cached;
}
