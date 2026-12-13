import { z } from 'zod';

export interface Config {
  databaseUrl: string;
  webOrigin: string;
  port: number;
  cookieSecure: boolean;
  s3: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKey: string;
    secretKey: string;
    forcePathStyle: boolean;
  };
  smtpUrl: string;
  mailFrom: string;
  nodeEnv: string;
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
  S3_ENDPOINT: z.string().default('http://localhost:9000'),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('tony'),
  S3_ACCESS_KEY: z.string().default('tony'),
  S3_SECRET_KEY: z.string().default('tony-minio-secret'),
  S3_FORCE_PATH_STYLE: boolString(true),
  SMTP_URL: z.string().default('smtp://localhost:1025'),
  MAIL_FROM: z.string().default('Tony <nao-responda@tony.local>'),
  NODE_ENV: z.string().default('development'),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = envSchema.parse(env);
  return {
    databaseUrl: e.DATABASE_URL,
    webOrigin: e.WEB_ORIGIN,
    port: e.PORT,
    cookieSecure: e.COOKIE_SECURE,
    s3: {
      endpoint: e.S3_ENDPOINT,
      region: e.S3_REGION,
      bucket: e.S3_BUCKET,
      accessKey: e.S3_ACCESS_KEY,
      secretKey: e.S3_SECRET_KEY,
      forcePathStyle: e.S3_FORCE_PATH_STYLE,
    },
    smtpUrl: e.SMTP_URL,
    mailFrom: e.MAIL_FROM,
    nodeEnv: e.NODE_ENV,
  };
}
