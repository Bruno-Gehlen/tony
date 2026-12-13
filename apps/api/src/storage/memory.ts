import type { Storage } from './storage.js';

/** Storage em memória para testes: `presignPut` devolve `memory://{key}`; o envio é simulado com `put`. */
export function createMemoryStorage(): Storage {
  const objects = new Map<string, { body: Buffer; contentType: string }>();
  return {
    async presignPut(key, contentType) {
      return { url: `memory://${key}`, headers: { 'Content-Type': contentType } };
    },
    async presignGet(key, opts) {
      return `memory://${key}${opts?.downloadName ? `?download=${encodeURIComponent(opts.downloadName)}` : ''}`;
    },
    async head(key) {
      const o = objects.get(key);
      return o ? { size: o.body.length, contentType: o.contentType } : null;
    },
    async get(key) {
      const o = objects.get(key);
      if (!o) throw new Error(`Objeto inexistente: ${key}`);
      return o.body;
    },
    async put(key, body, contentType) {
      objects.set(key, { body, contentType });
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}
