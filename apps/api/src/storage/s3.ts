import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Config } from '../config.js';
import { SIGNED_URL_TTL_SECONDS, type Storage } from './storage.js';

export function createS3Storage(config: Config['s3']): Storage {
  const clientFor = (endpoint: string) =>
    new S3Client({
      endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: { accessKeyId: config.accessKey, secretAccessKey: config.secretKey },
    });
  const client = clientFor(config.endpoint);
  // A assinatura inclui o host: as URLs entregues ao navegador são assinadas para o endereço público.
  const signer = config.publicEndpoint === config.endpoint ? client : clientFor(config.publicEndpoint);
  const Bucket = config.bucket;

  return {
    async presignPut(key, contentType, maxBytes) {
      // `ContentLength` entra na assinatura: o envio precisa ter exatamente esse tamanho.
      const url = await getSignedUrl(
        signer,
        new PutObjectCommand({ Bucket, Key: key, ContentType: contentType, ContentLength: maxBytes }),
        { expiresIn: SIGNED_URL_TTL_SECONDS },
      );
      return { url, headers: { 'Content-Type': contentType } };
    },
    async presignGet(key, opts) {
      return getSignedUrl(
        signer,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ...(opts?.downloadName
            ? { ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(opts.downloadName)}` }
            : {}),
        }),
        { expiresIn: SIGNED_URL_TTL_SECONDS },
      );
    },
    async head(key) {
      try {
        const r = await client.send(new HeadObjectCommand({ Bucket, Key: key }));
        return { size: r.ContentLength ?? 0, contentType: r.ContentType ?? 'application/octet-stream' };
      } catch (err) {
        const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
        if (e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404) return null;
        throw err;
      }
    },
    async get(key) {
      const r = await client.send(new GetObjectCommand({ Bucket, Key: key }));
      return Buffer.from(await r.Body!.transformToByteArray());
    },
    async put(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }));
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },
  };
}
