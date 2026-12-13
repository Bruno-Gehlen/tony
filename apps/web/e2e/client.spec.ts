import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';

const PASSWORD = 'demo-tony-1234';
const STAGE = 'Montagem em campo';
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
  // Um só projeto: `/p` abre direto o 0427 (no desktop, no Holograma; no celular, no Dados).
  await expect(page).toHaveURL(/\/p\/0427/);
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

test.describe.configure({ mode: 'serial' });

test('cliente entra, vê o holograma, clica na cabine e vê o detalhe', async ({ browser }) => {
  const { context, page } = await clientSession(browser);
  await expect(page.getByTestId('holo-canvas')).toBeVisible();
  await expect(page.locator('[data-holo-label="Z3"]')).toBeVisible();

  await page.getByRole('region', { name: 'Resumo do projeto' }).getByRole('button', { name: /Catação/ }).click();
  await expect(page).toHaveURL(/zona=Z3/);
  const label = page.locator('[data-holo-label="CT-01"]');
  await expect(label).toBeVisible();

  const center = await settledCenter(label);
  await page.mouse.click(center.x, center.y + 30);

  await expect(page).toHaveURL(/item=CT-01/);
  const detail = page.getByRole('region', { name: 'Detalhe do item' });
  await expect(detail.getByRole('heading', { name: 'Cabine de triagem' })).toBeVisible();
  await expect(detail).toContainText(STAGE);
  await context.close();
});

test('Ver nos dados → leva à tabela com a linha da cabine destacada', async ({ browser }) => {
  const { context, page } = await clientSession(browser);
  await page.goto('/p/0427?item=CT-01');
  const detail = page.getByRole('region', { name: 'Detalhe do item' });
  await detail.getByRole('button', { name: 'Ver nos dados →' }).click();

  await expect(page).toHaveURL(/modo=dados/);
  await expect(page).toHaveURL(/item=CT-01/);
  await expect(page.locator('tr[data-tag="CT-01"]')).toHaveAttribute('aria-current', 'true');
  await context.close();
});

test('líder muda a etapa da cabine e o holograma do cliente atualiza sem recarregar', async ({ browser }) => {
  const client = await clientSession(browser);
  await client.page.goto('/p/0427?item=CT-01');
  const detail = client.page.getByRole('region', { name: 'Detalhe do item' });
  await expect(detail.getByRole('heading', { name: 'Cabine de triagem' })).toBeVisible();
  await expect(detail).toContainText('74%');
  const label = client.page.locator('[data-holo-label="CT-01"]');
  await expect(label).toContainText('74%');

  const leaderContext = await browser.newContext();
  const leader = await leaderContext.newPage();
  await login(leader, 'lider@demo.local');
  await expect(leader.getByRole('heading', { name: 'Projetos' })).toBeVisible();
  await leader.getByRole('row', { name: /0427/ }).getByRole('link').click();
  await leader.getByRole('row', { name: /CT-01/ }).click();
  await expect(leader.getByLabel(STAGE_NUMBER)).toHaveValue('60');

  try {
    await leader.getByLabel(STAGE_NUMBER).fill('75');
    await expect(leader.getByLabel('Total do item')).toHaveText('80%');

    await expect(detail).toContainText('80%', { timeout: 7_000 });
    await expect(label).toContainText('80%');
    await expect(client.page).toHaveURL(/item=CT-01/);
  } finally {
    // Devolve a etapa ao valor do seed: o painel da fábrica (panel.spec) parte de 60.
    await leader.getByLabel(STAGE_NUMBER).fill('60');
    await expect(leader.getByLabel('Total do item')).toHaveText('74%');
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
