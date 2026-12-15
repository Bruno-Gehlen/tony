import { chromium, type Browser, type BrowserContext } from 'playwright-core';

/** Converte o HTML de impressão em PDF. Injetável em `AppDeps` (os testes usam um falso). */
export interface PdfRenderer {
  render(html: string, opts: { footerTemplate: string }): Promise<Buffer>;
  close(): Promise<void>;
}

/** Gerações demais ao mesmo tempo, ou uma geração que passou do tempo-limite. */
export class ReportBusyError extends Error {
  constructor(message = 'Muitos relatórios sendo gerados agora.') {
    super(message);
    this.name = 'ReportBusyError';
  }
}

/**
 * Chromium headless via `playwright-core`. O navegador abre só na primeira geração e é reaproveitado; cada
 * geração usa um contexto próprio, fechado no fim. Acima de `maxConcurrent` gerações simultâneas, ou passado
 * `timeoutMs`, rejeita com `ReportBusyError`. Se o navegador cair, a próxima geração o reabre.
 */
export function createChromiumRenderer(opts: {
  executablePath?: string;
  maxConcurrent?: number;
  timeoutMs?: number;
}): PdfRenderer {
  const maxConcurrent = opts.maxConcurrent ?? 2;
  const timeoutMs = opts.timeoutMs ?? 30_000;
  let browser: Promise<Browser> | null = null;
  let active = 0;

  function getBrowser(): Promise<Browser> {
    if (!browser) {
      const launching = chromium.launch({ headless: true, executablePath: opts.executablePath || undefined });
      browser = launching;
      launching.then(
        (b) => b.on('disconnected', () => {
          if (browser === launching) browser = null;
        }),
        () => {
          if (browser === launching) browser = null;
        },
      );
    }
    return browser;
  }

  async function generate(html: string, footerTemplate: string, abort: { aborted: boolean; context?: BrowserContext }) {
    const b = await getBrowser();
    if (abort.aborted) throw new ReportBusyError();
    // Sem JavaScript e sem rede: o HTML só traz conteúdo embutido (fontes, logo e fotos em data URI).
    const context = await b.newContext({ javaScriptEnabled: false, offline: true });
    abort.context = context;
    try {
      if (abort.aborted) throw new ReportBusyError();
      const page = await context.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      return await page.pdf({
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate,
        preferCSSPageSize: true,
      });
    } finally {
      await context.close().catch(() => {});
    }
  }

  return {
    async render(html, { footerTemplate }) {
      if (active >= maxConcurrent) throw new ReportBusyError();
      active++;
      const abort: { aborted: boolean; context?: BrowserContext } = { aborted: false };
      // A vaga só é devolvida quando o trabalho termina de fato (no tempo estourado, fechar o contexto o encerra).
      const work = generate(html, footerTemplate, abort).finally(() => {
        active--;
      });
      let timer: NodeJS.Timeout | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          abort.aborted = true;
          void abort.context?.close().catch(() => {});
          reject(new ReportBusyError('Tempo-limite da geração do relatório estourado.'));
        }, timeoutMs);
      });
      work.catch(() => {}); // rejeição tardia após o tempo estourado não vira "unhandled"
      try {
        return await Promise.race([work, timeout]);
      } finally {
        clearTimeout(timer);
      }
    },
    async close() {
      const current = browser;
      browser = null;
      if (current) await current.then((b) => b.close()).catch(() => {});
    },
  };
}
