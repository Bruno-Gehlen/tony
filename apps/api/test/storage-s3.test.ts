import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createS3Storage } from '../src/storage/s3.js';

const base = { DATABASE_URL: 'postgres://x/y' };

describe('S3: endereço público das URLs pré-assinadas', () => {
  it('S3_PUBLIC_ENDPOINT ausente usa o S3_ENDPOINT', () => {
    const c = loadConfig({ ...base, S3_ENDPOINT: 'http://localhost:9000' });
    expect(c.s3.publicEndpoint).toBe('http://localhost:9000');
  });

  it('URLs de envio e de leitura saem assinadas para o endereço público', async () => {
    const c = loadConfig({ ...base, S3_ENDPOINT: 'http://minio:9000', S3_PUBLIC_ENDPOINT: 'http://localhost:9000' });
    const storage = createS3Storage(c.s3);
    const put = await storage.presignPut('fotos/a.jpg', 'image/jpeg', 1234);
    const get = await storage.presignGet('fotos/a.jpg');
    expect(new URL(put.url).host).toBe('localhost:9000');
    expect(new URL(get).host).toBe('localhost:9000');
  });
});
