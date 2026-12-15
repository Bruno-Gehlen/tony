import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WEIGHTS = [400, 600, 700] as const;

let cached: Promise<string> | null = null;

/** `@font-face` de Inter 400/600/700 latin, woff2 em base64 (sem rede). Memorizado. */
export function loadFontCss(): Promise<string> {
  cached ??= (async () => {
    const faces = await Promise.all(
      WEIGHTS.map(async (w) => {
        const file = require.resolve(`@fontsource/inter/files/inter-latin-${w}-normal.woff2`);
        const b64 = (await readFile(file)).toString('base64');
        return `@font-face{font-family:'Inter';font-style:normal;font-weight:${w};src:url(data:font/woff2;base64,${b64}) format('woff2');}`;
      }),
    );
    return faces.join('\n');
  })().catch((err) => {
    cached = null;
    throw err;
  });
  return cached;
}
