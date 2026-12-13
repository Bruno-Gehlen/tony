export interface Storage {
  presignPut(key: string, contentType: string, maxBytes: number): Promise<{ url: string; headers: Record<string, string> }>;
  presignGet(key: string, opts?: { downloadName?: string }): Promise<string>;
  head(key: string): Promise<{ size: number; contentType: string } | null>;
  get(key: string): Promise<Buffer>;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** URLs assinadas valem 10 minutos. */
export const SIGNED_URL_TTL_SECONDS = 600;
