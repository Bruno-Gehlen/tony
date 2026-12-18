import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

const PASSWORD = 'demo-tony-1234';
const STAGE = 'Montagem e instalação';
const STAGE_NUMBER = `Progresso de ${STAGE} (número)`;

async function login(page: Page, email: string) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Projetos' })).toBeVisible();
}

async function newSession(browser: Browser, email: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, email);
  return { context, page };
}

/** Abre o projeto ORIZON pela lista e devolve o id (da URL). */
async function openProject(page: Page): Promise<string> {
  await page.getByRole('row', { name: /ORIZON/ }).getByRole('link').click();
  await expect(page).toHaveURL(/\/admin\/projetos\/[^/]+\/itens/);
  return /\/admin\/projetos\/([^/]+)\//.exec(page.url())![1]!;
}

async function openItem(page: Page, tag: string) {
  await page.getByRole('row', { name: new RegExp(tag) }).click();
  await expect(page.getByLabel(STAGE_NUMBER)).toBeVisible();
}

async function setStage(page: Page, value: number) {
  await page.getByLabel(STAGE_NUMBER).fill(String(value));
}

test.describe.configure({ mode: 'serial' });

test('líder muda a etapa de 0 para 20, salva e o valor persiste após recarregar', async ({ browser }) => {
  const { context, page } = await newSession(browser, 'lider@demo.local');
  await openProject(page);
  await openItem(page, 'CB-01');
  await expect(page.getByLabel(STAGE_NUMBER)).toHaveValue('0');
  await expect(page.getByLabel('Total do item')).toHaveText('35%');

  await setStage(page, 20);
  await expect(page.getByRole('status').filter({ hasText: 'Salvo' }).first()).toBeVisible();
  await expect(page.getByLabel('Total do item')).toHaveText('42%');

  await page.reload();
  await expect(page.getByLabel(STAGE_NUMBER)).toHaveValue('20');
  await expect(page.getByLabel('Total do item')).toHaveText('42%');
  await context.close();
});

test('tempo real: a mudança numa aba aparece na outra sem recarregar', async ({ browser }) => {
  const a = await newSession(browser, 'lider@demo.local');
  const b = await newSession(browser, 'lider@demo.local');
  await openProject(a.page);
  await openProject(b.page);

  const rowB = b.page.getByRole('row', { name: /CB-01/ });
  await expect(rowB).toContainText('42%');

  await openItem(a.page, 'CB-01');
  await setStage(a.page, 40);
  await expect(a.page.getByRole('status').filter({ hasText: 'Salvo' }).first()).toBeVisible();
  const total = (await a.page.getByLabel('Total do item').textContent())!.trim();
  expect(total).not.toBe('42%');

  await expect(rowB).toContainText(total, { timeout: 5_000 });
  await a.context.close();
  await b.context.close();
});

test('desfazer devolve a etapa ao valor anterior', async ({ browser }) => {
  const { context, page } = await newSession(browser, 'lider@demo.local');
  await openProject(page);
  await openItem(page, 'CB-01');
  await expect(page.getByLabel(STAGE_NUMBER)).toHaveValue('40');

  await setStage(page, 60);
  const toast = page.getByRole('status').filter({ hasText: 'Salvo' }).filter({ has: page.getByRole('button', { name: 'Desfazer' }) });
  await toast.getByRole('button', { name: 'Desfazer' }).click();

  await expect(page.getByLabel(STAGE_NUMBER)).toHaveValue('40');
  await context.close();
});

test('líder não acessa a aba de planejamento por link', async ({ browser }) => {
  const { context, page } = await newSession(browser, 'lider@demo.local');
  const id = await openProject(page);
  await page.goto(`/admin/projetos/${id}/planejamento`);
  await expect(page.getByText('Você não tem acesso a esta área.')).toBeVisible();
  await context.close();
});

test('o marco criado pelo admin aparece para o líder', async ({ browser }) => {
  const admin = await newSession(browser, 'admin@demo.local');
  const leader = await newSession(browser, 'lider@demo.local');
  const id = await openProject(admin.page);

  await admin.page.goto(`/admin/projetos/${id}/marcos`);
  await admin.page.getByRole('button', { name: 'Novo marco' }).click();
  const dialog = admin.page.getByRole('dialog', { name: 'Novo marco' });
  await dialog.getByLabel('Nome').fill('Vistoria final do cliente');
  await dialog.getByLabel('Data prevista').fill('2027-03-15');
  await dialog.getByRole('button', { name: 'Criar marco' }).click();
  await expect(admin.page.getByLabel('Nome do marco', { exact: true }).and(admin.page.locator('input[value="Vistoria final do cliente"]'))).toBeVisible();

  await leader.page.goto(`/admin/projetos/${id}/marcos`);
  await expect(leader.page.getByText('Vistoria final do cliente')).toBeVisible();
  await admin.context.close();
  await leader.context.close();
});

// PNG 8×8 verde: a API gera miniatura e versão média a partir dele.
const PNG_8X8 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGNQWOCAFTEMLQkA+jBAAZqUh9YAAAAASUVORK5CYII=',
  'base64',
);

test('foto enviada pelo líder fica guardada e a miniatura abre', async ({ browser }) => {
  const { context, page } = await newSession(browser, 'lider@demo.local');
  await openProject(page);
  await openItem(page, 'SL-01');
  await page.getByLabel('Escolher fotos').setInputFiles({ name: 'obra.png', mimeType: 'image/png', buffer: PNG_8X8 });
  const thumb = page.getByRole('list', { name: 'Fotos do item' }).getByRole('img').first();
  await expect(thumb).toBeVisible();
  await expect(thumb).toHaveAttribute('src', /\/api\/arquivos\//);
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  await context.close();
});
