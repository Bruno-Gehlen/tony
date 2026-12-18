import { z } from 'zod';

export interface Config {
  databaseUrl: string;
  webOrigin: string;
  port: number;
  cookieSecure: boolean;
  /** Onde ficam fotos e documentos: no próprio Postgres (padrão) ou num S3/MinIO. */
  storage: 'postgres' | 's3';
  /** Segredo dos links de arquivo do Postgres; vazio = aleatório a cada subida (links valem 10 min). */
  filesSecret?: string;
  s3: {
    /** Endereço que a API usa para falar com o S3/MinIO (ex.: `http://minio:9000` dentro do Docker). */
    endpoint: string;
    /** Endereço que o navegador alcança, usado nas URLs pré-assinadas. Padrão: o mesmo de `endpoint`. */
    publicEndpoint: string;
    region: string;
    bucket: string;
    accessKey: string;
    secretKey: string;
    forcePathStyle: boolean;
  };
  smtpUrl: string;
  mailFrom: string;
  nodeEnv: string;
  /** Repasse ao `trustProxy` do Fastify: false, true ou lista de IPs/CIDR do proxy. */
  trustProxy: boolean | string;
  /** Chromium usado no relatório PDF; vazio = o do Playwright (`PLAYWRIGHT_BROWSERS_PATH`). */
  chromiumPath?: string;
}

/**
 * TRUST_PROXY vazio/false: desligado; true: confia em qualquer proxy; ou lista de IPs/CIDR separada por
 * vírgula. Contagem de saltos não é aceita: o Fastify 5 a trata como "não confiar em ninguém".
 */
function parseTrustProxy(v: string | undefined): boolean | string {
  const s = (v ?? '').trim();
  if (s === '' || s.toLowerCase() === 'false') return false;
  if (s.toLowerCase() === 'true') return true;
  if (/^\d+$/.test(s)) {
    throw new Error('TRUST_PROXY: use true ou a lista de IPs/CIDR do proxy (ex.: 10.0.0.0/8), não um número de saltos.');
  }
  return s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .join(',');
}

const boolString = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : v.toLowerCase() !== 'false'));

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  PORT: z.coerce.number().int().default(3000),
  COOKIE_SECURE: boolString(true),
  STORAGE: z.enum(['postgres', 's3']).default('postgres'),
  FILES_SECRET: z.string().optional(),
  S3_ENDPOINT: z.string().default('http://localhost:9000'),
  S3_PUBLIC_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('tony'),
  S3_ACCESS_KEY: z.string().default('tony'),
  S3_SECRET_KEY: z.string().default('tony-minio-secret'),
  S3_FORCE_PATH_STYLE: boolString(true),
  SMTP_URL: z.string().default('smtp://localhost:1025'),
  MAIL_FROM: z.string().default('Tony <nao-responda@tony.local>'),
  NODE_ENV: z.string().default('development'),
  TRUST_PROXY: z.string().optional(),
  CHROMIUM_PATH: z.string().optional(),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = envSchema.parse(env);
  return {
    databaseUrl: e.DATABASE_URL,
    webOrigin: e.WEB_ORIGIN,
    port: e.PORT,
    cookieSecure: e.COOKIE_SECURE,
    storage: e.STORAGE,
    filesSecret: e.FILES_SECRET || undefined,
    s3: {
      endpoint: e.S3_ENDPOINT,
      publicEndpoint: e.S3_PUBLIC_ENDPOINT || e.S3_ENDPOINT,
      region: e.S3_REGION,
      bucket: e.S3_BUCKET,
      accessKey: e.S3_ACCESS_KEY,
      secretKey: e.S3_SECRET_KEY,
      forcePathStyle: e.S3_FORCE_PATH_STYLE,
    },
    smtpUrl: e.SMTP_URL,
    mailFrom: e.MAIL_FROM,
    nodeEnv: e.NODE_ENV,
    trustProxy: parseTrustProxy(e.TRUST_PROXY),
    chromiumPath: e.CHROMIUM_PATH || undefined,
  };
}
