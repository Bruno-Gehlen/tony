import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';

const PASSWORD = 'demo-tony-1234';
const STAGE = 'Montagem e instalação';
const STAGE_NUMBER = `Progresso de ${STAGE} (número)`;

async function login(page: Page, email: string) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function clientSession(
  browser: Browser,
  options: Parameters<Browser['newContext']>[0] = {},
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await login(page, 'cliente@demo.local');
  // Um só projeto: `/p` abre direto o ORIZON (no desktop, no Holograma; no celular, no Dados).
  await expect(page).toHaveURL(/\/p\/ORIZON/);
  await expect(page.getByRole('group', { name: 'Modo de visualização' })).toBeVisible();
  return { context, page };
}

/** Espera o rótulo parar de se mexer (fim do voo da câmera) e devolve o centro dele na tela. */
async function settledCenter(label: Locator): Promise<{ x: number; y: number }> {
  let last = '';
  let same = 0;
  for (let i = 0; i < 60; i++) {
    const box = await label.boundingBox();
    const key = box ? `${Math.round(box.x)},${Math.round(box.y)}` : '';
    same = key && key === last ? same + 1 : 0;
    last = key;
    if (same >= 3) return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
    await label.page().waitForTimeout(100);
  }
  throw new Error('o rótulo não parou de se mexer');
}

/** Caixas na tela dos rótulos de zona da visão geral. */
async function zoneLabelBoxes(page: Page) {
  return page.locator('[data-holo-label^="Z"]').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { key: e.getAttribute('data-holo-label')!, x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
}

type Box = Awaited<ReturnType<typeof zoneLabelBoxes>>[number];
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test.describe.configure({ mode: 'serial' });

test('cliente entra, vê o holograma, clica no classificador e vê o detalhe', async ({ browser }) => {
  const { context, page } = await clientSession(browser);
  await expect(page.getByTestId('holo-canvas')).toBeVisible();
  await expect(page.locator('[data-holo-label="Z4"]')).toBeVisible();
  // Visão geral: nenhum rótulo de zona por cima de outro.
  await expect
    .poll(async () => {
      const boxes = await zoneLabelBoxes(page);
      return boxes.length >= 6 && boxes.every((a) => boxes.every((b) => a === b || !overlaps(a, b)));
    })
    .toBe(true);

  await page.getByRole('region', { name: 'Resumo do projeto' }).getByRole('button', { name: /Classificação/ }).click();
  await expect(page).toHaveURL(/zona=Z4/);
  const label = page.locator('[data-holo-label="CB-01"]');
  await expect(label).toBeVisible();

  // A peça fica logo abaixo da âncora do rótulo (sem o deslocamento `--dy` do espalhamento), mas há peças
  // coladas nela: varre uma pequena grade ao redor. Depois de cada clique espera a URL reagir; se caiu em outra
  // peça (a câmera se move), refoca o setor e recomeça a varredura da posição seguinte, para o resultado não
  // depender de o clique anterior ter terminado.
  const zoneButton = page.getByRole('region', { name: 'Resumo do projeto' }).getByRole('button', { name: /Classificação/ });
  const points: [number, number][] = [];
  for (let oy = 28; oy <= 48; oy += 4) for (let ox = 15; ox <= 40; ox += 5) points.push([ox, oy]);
  let picked = false;
  for (const [ox, oy] of points) {
    const center = await settledCenter(page.locator('[data-holo-label="CB-01"]'));
    const dy = await page.locator('[data-holo-label="CB-01"]').evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--dy')) || 0);
    await page.mouse.click(center.x + ox, center.y - dy + oy);
    const hit = await expect
      .poll(() => (/item=([^&]+)/.exec(page.url()) ?? [])[1] ?? null, { timeout: 1_500 })
      .not.toBeNull()
      .then(() => true, () => false);
    if (!hit) continue;
    if (/item=CB-01/.test(page.url())) {
      picked = true;
      break;
    }
    await zoneButton.click();
    await expect(page).not.toHaveURL(/item=/);
  }
  expect(picked).toBe(true);

  await expect(page).toHaveURL(/item=CB-01/);
  const detail = page.getByRole('region', { name: 'Detalhe do item' });
  await expect(detail.getByRole('heading', { name: 'Classificador balístico 1' })).toBeVisible();
  await expect(detail).toContainText(STAGE);
  await context.close();
});

test('Ver nos dados → leva à tabela com a linha do classificador destacada', async ({ browser }) => {
  const { context, page } = await clientSession(browser);
  await page.goto('/p/ORIZON?item=CB-01');
  const detail = page.getByRole('region', { name: 'Detalhe do item' });
  await detail.getByRole('button', { name: 'Ver nos dados →' }).click();

  await expect(page).toHaveURL(/modo=dados/);
  await expect(page).toHaveURL(/item=CB-01/);
  await expect(page.locator('tr[data-tag="CB-01"]')).toHaveAttribute('aria-current', 'true');
  await context.close();
});

test('líder muda a etapa do classificador e o holograma do cliente atualiza sem recarregar', async ({ browser }) => {
  const client = await clientSession(browser);
  await client.page.goto('/p/ORIZON?item=CB-01');
  const detail = client.page.getByRole('region', { name: 'Detalhe do item' });
  await expect(detail.getByRole('heading', { name: 'Classificador balístico 1' })).toBeVisible();
  await expect(detail).toContainText('35%');
  const label = client.page.locator('[data-holo-label="CB-01"]');
  await expect(label).toContainText('35%');
  // Marca na janela: some se a página recarregar. Centro do rótulo: muda se a câmera se mexer.
  await client.page.evaluate(() => {
    (window as unknown as { __semRecarga?: boolean }).__semRecarga = true;
  });
  const before = await settledCenter(label);

  const leaderContext = await browser.newContext();
  const leader = await leaderContext.newPage();
  await login(leader, 'lider@demo.local');
  await expect(leader.getByRole('heading', { name: 'Projetos' })).toBeVisible();
  await leader.getByRole('row', { name: /ORIZON/ }).getByRole('link').click();
  await leader.getByRole('row', { name: /CB-01/ }).click();
  await expect(leader.getByLabel(STAGE_NUMBER)).toHaveValue('0');

  try {
    await leader.getByLabel(STAGE_NUMBER).fill('20');
    await expect(leader.getByLabel('Total do item')).toHaveText('42%');

    await expect(detail).toContainText('42%', { timeout: 7_000 });
    await expect(label).toContainText('42%');
    await expect(client.page).toHaveURL(/item=CB-01/);
    expect(await client.page.evaluate(() => (window as unknown as { __semRecarga?: boolean }).__semRecarga)).toBe(true);
    const after = await settledCenter(label);
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(2);
  } finally {
    // Devolve a etapa ao valor do seed: o painel da fábrica (panel.spec) parte de 0.
    await leader.getByLabel(STAGE_NUMBER).fill('0');
    await expect(leader.getByLabel('Total do item')).toHaveText('35%');
    await leaderContext.close();
    await client.context.close();
  }
});

test('celular abre no modo Dados com os indicadores', async ({ browser }) => {
  const { context, page } = await clientSession(browser, { viewport: { width: 390, height: 844 } });
  await expect(page.getByRole('region', { name: 'Indicadores' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dados' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Holograma' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('holo-canvas')).toHaveCount(0);
  await context.close();
});

test('modo Dados: gerar o Relatório PDF baixa um arquivo PDF', async ({ browser }) => {
  const { context, page } = await clientSession(browser, { viewport: { width: 390, height: 844 } });
  await page.getByRole('button', { name: 'Relatório PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Relatório PDF' });
  await expect(dialog.getByRole('radio', { name: 'Mês' })).toBeChecked();
  const download = page.waitForEvent('download', { timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Gerar PDF' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^UTM-.+-relatorio-\d{4}-\d{2}\.pdf$/);
  const { readFile } = await import('node:fs/promises');
  const bytes = await readFile((await file.path())!);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  await expect(dialog).toBeHidden();
  await context.close();
});

test('cliente navega para Fotos e Documentos e volta ao Acompanhamento no mesmo modo', async ({ browser }) => {
  const { context, page } = await clientSession(browser);
  await page.getByRole('button', { name: 'Dados' }).click();
  await expect(page).toHaveURL(/modo=dados/);
  await expect(page.getByRole('region', { name: 'Indicadores' })).toBeVisible();

  const tabs = page.getByRole('navigation', { name: 'Abas do projeto' });
  await tabs.getByRole('link', { name: 'Fotos' }).click();
  await expect(page).toHaveURL(/\/p\/ORIZON\/fotos$/);
  await expect(page.getByRole('heading', { name: 'Fotos', level: 1 })).toBeVisible();

  await tabs.getByRole('link', { name: 'Documentos' }).click();
  await expect(page).toHaveURL(/\/p\/ORIZON\/documentos$/);
  await expect(page.getByRole('heading', { name: 'Documentos', level: 1 })).toBeVisible();

  await tabs.getByRole('link', { name: 'Acompanhamento' }).click();
  await expect(page).toHaveURL(/\/p\/ORIZON\?modo=dados$/);
  await expect(page.getByRole('button', { name: 'Dados' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Indicadores' })).toBeVisible();
  await context.close();
});

test('cliente digitando /p/9999 vê "Projeto não encontrado."', async ({ browser }) => {
  const { context, page } = await clientSession(browser);
  await page.goto('/p/9999');
  await expect(page.getByText('Projeto não encontrado.')).toBeVisible();
  await page.getByRole('link', { name: 'Voltar aos meus projetos' }).click();
  // Um só projeto: `/p` leva de volta ao ORIZON.
  await expect(page).toHaveURL(/\/p\/ORIZON/);
  await context.close();
});

test('tecla D alterna para o modo Dados e o holograma para de renderizar', async ({ browser }) => {
  const { context, page } = await clientSession(browser);
  const canvas = page.getByTestId('holo-canvas');
  await expect(canvas).toBeVisible();
  await page.locator('body').click({ position: { x: 5, y: 5 } });

  await page.keyboard.press('d');
  await expect(page).toHaveURL(/modo=dados/);
  await expect(page.getByRole('region', { name: 'Indicadores' })).toBeVisible();
  // O canvas continua montado (a câmera não reinicia), mas oculto e sem quadros.
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toBeHidden();
  await expect(page.locator('section[aria-label="Holograma"]')).toHaveAttribute('data-active', 'false');

  await page.keyboard.press('d');
  await expect(page).not.toHaveURL(/modo=dados/);
  await expect(canvas).toBeVisible();
  await context.close();
});

test('celular: "Pintar por" mostra os três botões inteiros e o holograma vai até o fim da tela', async ({ browser }) => {
  const { context, page } = await clientSession(browser, { viewport: { width: 390, height: 844 } });
  await page.goto('/p/ORIZON?modo=holo');
  const canvas = page.getByTestId('holo-canvas');
  await expect(canvas).toBeVisible();
  const group = page.getByRole('group', { name: 'Pintar por' });
  for (const name of ['Projeto', 'Status', 'Zona']) {
    const box = (await group.getByRole('button', { name }).boundingBox())!;
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, name).toBeLessThanOrEqual(390);
  }
  const reset = (await page.getByRole('button', { name: '⟲ Visão geral' }).boundingBox())!;
  expect(reset.x + reset.width).toBeLessThanOrEqual(390);
  // Sem faixa vazia embaixo: o canvas termina na borda da tela, e a página não rola.
  const c = (await canvas.boundingBox())!;
  expect(Math.abs(c.y + c.height - 844)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(844);
  await context.close();
});

test('desktop: o holograma vai até o fim da tela, sem faixa vazia embaixo', async ({ browser }) => {
  const { context, page } = await clientSession(browser, { viewport: { width: 1440, height: 900 } });
  const c = (await page.getByTestId('holo-canvas').boundingBox())!;
  expect(Math.abs(c.y + c.height - 900)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(900);
  await context.close();
});
