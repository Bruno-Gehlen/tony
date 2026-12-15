# Relatório PDF do projeto — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o cliente, o líder e o administrador geram um PDF claro, assinado pela fábrica, com o andamento do projeto num mês escolhido ou desde o início.

**Architecture:** a API monta os dados do período (`report/data.ts`) com as mesmas funções de cálculo e os mesmos snapshots diários do modo Dados, transforma em HTML de impressão (`report/html.ts`, SVG da curva, fontes, logo e fotos embutidos) e converte em PDF com Chromium headless (`playwright-core`) por um `PdfRenderer` injetável em `AppDeps`. O site ganha uma janela "Relatório PDF" no modo Dados e no painel da fábrica.

**Tech Stack:** Fastify 5, Drizzle/Postgres 16, Zod 4, `playwright-core` 1.63.0, `@fontsource/inter`, React 19 + TanStack Query + MSW (testes), Vitest, Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-14-relatorio-pdf-design.md` (documento-mãe: `docs/superpowers/specs/2026-12-13-plataforma-utm-design.md`).

## Global Constraints

- Todo % sai de `summarizeProject`/`curvePoints` e de `progress_snapshots`; nenhuma fórmula nova de %. Exibição de % com `displayPercent` (inteiro; `null` → "—").
- Datas e "hoje" em America/Sao_Paulo (`todayInSaoPaulo(app.deps.clock())`); datas exibidas em dd/mm/aaaa (`formatBR`); emissão "dd/mm/aaaa hh:mm".
- Sem snapshot até a data → "—" (nunca 0%). Snapshots `manual` valem como `auto`.
- Período: `periodo=AAAA-MM` ou `periodo=inicio`. Mês válido = do mais tardio entre o mês do contrato e o mês do primeiro snapshot do projeto até o mês atual.
- Quem gera: quem tem `loadProject(..., 'read')`. Nada de `item_notes` internas no relatório; feed e fotos pelas mesmas regras de `listFeed`/`listPhotos`.
- Frase fixa, exata, na página de assinatura: `Documento informativo do avanço físico segundo critério técnico da fábrica; não substitui o boletim de medição do contrato.`
- Rodapé em todas as páginas, inclusive a capa (o rodapé do Chromium não distingue páginas; desvio consciente da spec §4): `Projeto <código> · <rótulo do período> · página X de Y`.
- Rótulos de período: mês → `novembro de 2026`; início → `desde o início até 14/12/2026`.
- Nomes de arquivo: `UTM-<código>-relatorio-2026-11.pdf` e `UTM-<código>-relatorio-inicio-ate-2026-12-14.pdf` (código passa pelo mesmo `safe()` de `routes/spreadsheet.ts`).
- Tom claro: fundo branco; verde da marca `#144F32` em títulos e destaques; situação sempre escrita ("No prazo", "Atenção", "Atrasado"; marcos "Concluído em dd/mm/aaaa", "Atrasado", "Previsto para dd/mm/aaaa").
- No máximo 2 gerações simultâneas; tempo-limite 30 s; ocupado/tempo estourado → 503 `report_busy`, mensagem `Muitos relatórios sendo gerados agora; tente de novo em alguns segundos.`
- Até 12 fotos, as mais recentes do período, a miniatura (`thumb_key`), embutida em base64.
- Testes da API rodam contra Postgres real: `TEST_DATABASE_URL=postgres://tony:tony@localhost:5432/tony_test` neste ambiente (padrão do repositório: porta 5439). Nunca rodar `playwright install` aqui; o Chromium já está em `/opt/pw-browsers` (`PLAYWRIGHT_BROWSERS_PATH`).
- Textos de interface em português do Brasil.

## Review Focus

- **Mês sem nenhum snapshot (projeto antigo cadastrado tarde, ou item criado no mês):** colunas mostram "—" e o avanço "—", sem quebrar a tabela nem virar 0. Teste na Task 4.
- **Nome de projeto, item, legenda ou nota com `<`, `&`, aspas ou emoji:** sai como texto, nunca como HTML. Teste na Task 5.
- **Mês fechado na virada de fuso (snapshot do dia 30/11 gravado 00:05 de 01/12 em Brasília):** o fim de novembro usa o snapshot de data `2026-11-30`. Teste na Task 4 com o relógio em `2026-12-01T03:30:00Z`.
- **Duas pessoas clicando "Gerar" ao mesmo tempo três vezes:** a terceira recebe 503 com a mensagem de ocupado e o navegador mostra a mensagem na janela, sem travar. Testes nas Tasks 6 e 7.
- **Foto cuja miniatura sumiu do armazenamento:** a foto é pulada e o PDF sai. Teste na Task 4.

---

### Task 1: Responsável técnico no projeto e data de resolução das pendências

**Files:**
- Modify: `apps/api/src/db/schema.ts`; gerar `apps/api/drizzle/0001_*.sql` com `pnpm --filter @tony/api db:generate`
- Modify: `packages/shared/src/api/admin.ts` (`ProjectUpdate`, `ProjectOut`)
- Modify: `apps/api/src/routes/admin.ts` (`toProjectOut`), `apps/api/src/routes/pendings.ts` (PATCH)
- Test: `apps/api/test/admin.test.ts`, `apps/api/test/structure.test.ts` (onde estão os testes de pendências; se não estiverem lá, no arquivo que cobre `/api/pendings/:id`)

**Interfaces:**
- Produces: colunas `projects.signer_name`, `signer_role`, `signer_registry` (`text`, null) → campos Drizzle `signerName`, `signerRole`, `signerRegistry`; `client_pendings.resolved_at` (`timestamptz`, null) → `resolvedAt`.
- Produces: `ProjectUpdate` aceita `signerName`, `signerRole`, `signerRegistry`: `z.string().trim().max(120)`, opcionais, `''` grava `null`; `ProjectOut` devolve os três como `string | null`.

- [ ] **Step 1: testes que falham**
  - `admin.test.ts` › `PATCH projeto grava e limpa o responsável técnico`: admin faz PATCH `{ signerName: 'Ana Souza', signerRole: 'Engenheira responsável', signerRegistry: 'CREA 123456/SP' }` → 200 e `project` traz os três; PATCH `{ signerName: '' }` → `signerName === null`; líder → 403; 121 caracteres → 400 com `fields.signerName`.
  - teste de pendências › `concluir grava resolved_at e reabrir apaga`: relógio em `START_AT`; PATCH `{ status: 'done' }` → linha no banco com `resolvedAt` = `START_AT`; PATCH `{ status: 'done' }` de novo uma hora depois não muda `resolvedAt`; PATCH `{ status: 'open' }` → `resolvedAt === null`.
- [ ] **Step 2:** rodar `TEST_DATABASE_URL=… pnpm vitest run --project api admin structure` → falham.
- [ ] **Step 3:** schema + migração gerada; schemas compartilhados; `toProjectOut` com os campos; no PATCH de pendência, ao mudar `status` de `open` para `done` gravar `resolvedAt: app.deps.clock()`, ao mudar para `open` gravar `null` (ler a linha atual na mesma transação para saber a transição).
- [ ] **Step 4:** testes passam; `pnpm typecheck` limpo.
- [ ] **Step 5:** commit `relatório: responsável técnico no projeto e data de resolução das pendências`.

### Task 2: Campos do responsável técnico no formulário do projeto

**Files:**
- Modify: `apps/web/src/admin/projects/ProjectForm.tsx`, `apps/web/src/admin/projects/ProjectLayout.tsx` (envio dos campos no PATCH)
- Test: `apps/web/src/admin/projects/projects.test.tsx`

**Interfaces:**
- Consumes: `ProjectUpdate`/`ProjectOut` da Task 1.

- [ ] **Step 1: teste que falha** `editar dados envia o responsável técnico`: abrir "Editar dados", ver o grupo "Responsável técnico (assina o relatório PDF)" com os campos "Nome", "Cargo" e "Registro profissional" (placeholder `CREA 000000/UF`), preencher e salvar → o handler MSW recebe `{ signerName, signerRole, signerRegistry }`. Na criação de projeto os campos não aparecem.
- [ ] **Step 2:** `pnpm vitest run --project web projects` → falha.
- [ ] **Step 3:** campos só no modo edição; valores iniciais de `ProjectOut` (`null` → `''`).
- [ ] **Step 4:** passa.
- [ ] **Step 5:** commit `relatório: responsável técnico no formulário do projeto`.

### Task 3: Período do relatório, snapshots numa data e lista de meses

**Files:**
- Create: `apps/api/src/report/period.ts`, `apps/api/src/routes/report.ts` (registrado em `app.ts` como as demais rotas)
- Modify: `apps/api/src/services/snapshots.ts` (nova função)
- Modify: `packages/shared/src/api/files.ts` ou novo `packages/shared/src/api/report.ts` exportado no `index.ts` (`ReportPeriodsResponse`)
- Test: `apps/api/test/report-period.test.ts`

**Interfaces:**
- Produces (em `report/period.ts`):
  ```ts
  export type ReportPeriod =
    | { kind: 'month'; month: string /* AAAA-MM */; start: IsoDate; end: IsoDate; closed: boolean; label: string }
    | { kind: 'inicio'; start: null; end: IsoDate; closed: false; label: string };
  export function parsePeriod(raw: string, today: IsoDate, firstMonth: string): ReportPeriod; // lança httpError(400,'invalid_period','Período inválido.')
  export function reportMonths(contractDate: IsoDate, firstSnapshot: IsoDate | null, today: IsoDate): string[]; // mais recente primeiro
  export function defaultPeriod(months: string[], today: IsoDate): string; // último mês fechado; senão o atual
  export function periodFileTag(p: ReportPeriod): string; // '2026-11' | 'inicio-ate-2026-12-14'
  ```
  `month.end` = último dia do mês se fechado; hoje se for o mês atual. `inicio.end` = hoje. `label`: `novembro de 2026` / `desde o início até 14/12/2026`.
- Produces (em `services/snapshots.ts`): `snapshotsAt(db: DbOrTx, projectId: string, date: IsoDate): Promise<Map<string, { actual: number | null; planned: number | null }>>` — para cada `scope_id`, a linha de maior `date <= date` (qualquer `source`); chave = `scopeId` (o id do projeto para o escopo projeto).
- Produces: `GET /api/projects/:projectId/report/periods` → `{ months: string[]; default: string }` (acesso `read`).

- [ ] **Step 1: testes que falham** (`report-period.test.ts`)
  - `reportMonths('2026-08-20', null, '2026-12-14')` → `['2026-12','2026-11','2026-10','2026-09','2026-08']`; com primeiro snapshot `2026-10-02` → começa em `2026-10`.
  - `defaultPeriod` → `'2026-11'`; com só `['2026-12']` → `'2026-12'`.
  - `parsePeriod('2026-11', '2026-12-14', '2026-08')` → `end '2026-11-30'`, `closed true`, `label 'novembro de 2026'`; `'2026-12'` → `end '2026-12-14'`, `closed false`; `'inicio'` → `label 'desde o início até 14/12/2026'`; `'2026-07'`, `'2027-01'`, `'2026-13'`, `'abc'` → 400 `invalid_period`.
  - `snapshotsAt`: com snapshots de item em 10/11 (40) e 28/11 (55) e consulta em 30/11 → 55; consulta em 05/11 → ausente no mapa; um `manual` conta.
  - rota: cliente com acesso → 200 com `default`; cliente de outro projeto → 404 (mesmo comportamento das outras rotas de leitura).
- [ ] **Step 2:** rodar → falham.
- [ ] **Step 3:** implementar; `snapshotsAt` com `select distinct on (scope_id) … where date <= $1 order by scope_id, date desc`.
- [ ] **Step 4:** passam.
- [ ] **Step 5:** commit `relatório: períodos e snapshots numa data`.

### Task 4: Dados do relatório

**Files:**
- Create: `apps/api/src/report/data.ts`
- Test: `apps/api/test/report-data.test.ts`

**Interfaces:**
- Consumes: `ReportPeriod`, `parsePeriod`, `snapshotsAt` (Task 3); `loadProject`, `loadProjectCalc`, `summarizeProject`, `curvePoints`, `loadProjectSnapshots`, `listFeed`'s query rules, `situationOf`.
- Produces:
  ```ts
  export interface PeriodPct { end: number | null; planned: number | null; advance: number | null } // advance = end − início, em pontos; null se end ou início desconhecido (início ausente em item criado no período = 0)
  export interface ReportData {
    project: { id: string; code: string; name: string; city: string; state: string; contractDelivery: IsoDate; clientNames: string[] };
    factoryName: string | null;
    signer: { name: string | null; role: string | null; registry: string | null };
    period: ReportPeriod;
    issuedAt: Date;
    overall: PeriodPct & { forecastDelivery: IsoDate | null; deliveryDeviationDays: number | null };
    curve: CurvePoint[];                 // pontos com date <= period.end
    zones: (PeriodPct & { id: string; code: string; name: string; situationToday: Situation | null })[];
    items: (PeriodPct & { id: string; zoneId: string; tag: string; name: string; stageToday: string | null; situationToday: Situation | null })[];
    milestones: { name: string; plannedDate: IsoDate; actualDate: IsoDate | null; forecastDate: IsoDate | null; state: 'done' | 'late' | 'planned' }[];
    pendings: { title: string; owner: string; dueDate: IsoDate; note: string; state: 'open' | 'resolved_in_period' }[];
    feed: { endedAt: string; zoneId: string; itemTag: string; itemName: string; summary: string; clientNote: string | null }[]; // ordem de data crescente
    photos: { dataUri: string; date: string; itemName: string | null; caption: string | null }[]; // até 12, mais recentes primeiro
  }
  export async function buildReportData(app: FastifyInstance, user: SessionUser, projectId: string, rawPeriod: string): Promise<ReportData>;
  ```
- Regras (spec §5): fim = snapshot em `period.end` se `closed`, senão o cálculo ao vivo de hoje; início = snapshot no dia anterior a `period.start` (mês) ou 0 (`inicio`); `situationToday`/`stageToday` sempre do cálculo de hoje (para zona: `fieldSchedule(...).situation` da zona, de `services/kpis.ts`). Marco: `actualDate <= end` → `done`; senão `(forecastDate ?? plannedDate) < end` → `late`; senão `planned`. Pendência: `createdAt <= fim do dia end` e (`status='open'` ou `resolvedAt > fim do dia end`) → `open`; `resolvedAt` dentro do período → `resolved_in_period`; `status='done'` com `resolvedAt` null → fora. Feed: `ended_at` entre início do dia `start` e fim do dia `end` (Brasília); `inicio` → até o fim de `end`. Fotos: `status='ready'`, com `thumb_key`, `coalesce(taken_at, created_at)` no período; miniatura lida por `storage.get`, `data:image/webp;base64,…`; falha de leitura → foto pulada. `factoryName` = nome da organização `kind='factory'` mais antiga. `clientNames` = organizações com acesso ao projeto.

- [ ] **Step 1: testes que falham** (`report-data.test.ts`, mundo de `seedWorld` + `seedDemoProject` com acesso do cliente A)
  - `mês atual usa os mesmos números do modo Dados`: `buildReportData(...,'2026-12')` → `overall.end` igual a `GET /api/projects/:id/overview` `summary.percent`; cada `items[i].end` igual ao `percent` do item no overview.
  - `mês fechado usa o snapshot do último dia`: gravar snapshots (via `upsertTodaySnapshots` com relógios em 31/10 e 30/11, mudando um estágio entre eles) e relógio em `2026-12-01T03:30:00Z` → `'2026-11'` tem `overall.end` = snapshot de 30/11 e `advance` = 30/11 − 31/10.
  - `sem snapshot vira traço`: projeto sem snapshots antes de 30/11 → `items[*].end === null` e `advance === null` para o mês fechado.
  - `item criado no mês começa em zero`: item sem snapshot em 31/10 mas com 25 em 30/11 → `advance === 25`.
  - `desde o início`: `advance === end` do projeto.
  - `marcos pelo fim do período`: marco realizado em 05/12 aparece `late` (previsto 20/11) no relatório de novembro e `done` no de dezembro.
  - `pendências do período`: aberta → `open`; resolvida em 10/11 → `resolved_in_period` em novembro e ausente em dezembro; concluída sem `resolvedAt` → ausente.
  - `feed e fotos só do período, nunca nota interna`: criar uma nota interna e uma nota para o cliente no item; o HTML-alvo não é testado aqui, mas `feed` não contém o texto da nota interna em nenhum campo; foto com `takenAt` null e `createdAt` no período entra; foto de outubro não entra no relatório de novembro; 13 fotos → 12, a mais antiga cai.
  - `miniatura ausente é pulada`: apagar a miniatura do `storage` de memória → `photos` sem ela, sem erro.
  - `acesso`: cliente B → 404; líder do projeto → ok.
- [ ] **Step 2:** rodar → falham.
- [ ] **Step 3:** implementar `buildReportData`.
- [ ] **Step 4:** passam.
- [ ] **Step 5:** commit `relatório: dados do período`.

### Task 5: HTML do relatório

**Files:**
- Create: `apps/api/src/report/html.ts`, `apps/api/src/report/assets.ts` (SVGs Vireo como strings: `vireo-wordmark.svg` de `/root/.claude/uploads/4134bf16-83a4-5f71-bd37-47d9d89834bb/51839fe2-vireo-wordmark.svg` e `vireo-symbol.svg` de `…/c0775492-vireo-symbol.svg`; copiar o conteúdo literal), `apps/api/src/report/fonts.ts`
- Modify: `apps/api/package.json` (+ `@fontsource/inter`)
- Test: `apps/api/test/report-html.test.ts`

**Interfaces:**
- Consumes: `ReportData` (Task 4).
- Produces: `renderReportHtml(data: ReportData): string` (documento completo, `<html lang="pt-BR">`, CSS `@page { size: A4; margin: 18mm 14mm 20mm }`); `reportFooterTemplate(data: ReportData): string` (rodapé no formato de `page.pdf({ footerTemplate })`, com `<span class="pageNumber">`/`<span class="totalPages">`); `loadFontCss(): Promise<string>` (`@font-face` de Inter 400/600/700 latin, `woff2` em base64, lidos de `@fontsource/inter/files/` via `createRequire(import.meta.url).resolve`, memorizado).

- [ ] **Step 1: testes que falham** (dados de exemplo montados à mão no teste)
  - contém, nesta ordem, os títulos `Relatório de andamento`, `Resumo`, `Por zona`, `Marcos e pendências do cliente`, `O que foi feito no período`, `Itens`, `Fotos do período`, `Assinatura`.
  - capa com nome, código, clientes, `Cidade/UF`, rótulo do período e `Emitido em 14/12/2026 10:32`; mês atual → contém `Mês em andamento: posição até 14/12/2026`; mês fechado → não contém.
  - mês fechado → cabeçalhos `Etapa hoje` e `Situação hoje`; mês atual → `Etapa atual` e `Situação`.
  - `null` aparece como `—`; avanço positivo como `+12 p.p.`.
  - situações escritas: `No prazo`, `Atenção`, `Atrasado`, `Concluído em 05/12/2026`, `Previsto para 20/01/2027`.
  - assinatura com signer preenchido mostra os três valores e `factoryName`; com tudo `null` mostra a linha e os rótulos `Nome` e `Cargo · Registro`; sempre contém a frase fixa das Global Constraints e `Local e data:`.
  - escape: nome `Usina <b>&"x"` aparece como `Usina &lt;b&gt;&amp;&quot;x&quot;` e nunca como `<b>`.
  - sem fotos no período → seção diz `Nenhuma foto registrada no período.`; sem atualizações → `Nenhuma atualização registrada no período.`
  - rodapé: `Projeto P-001 · novembro de 2026 · página <span class="pageNumber"></span> de <span class="totalPages"></span>`.
  - o HTML não referencia nenhuma URL externa (`http://`/`https://` fora de atributos `xmlns`).
- [ ] **Step 2:** rodar → falham.
- [ ] **Step 3:** implementar. Curva: SVG inline (planejado tracejado cinza, realizado verde `#144F32`, faixa do período em verde-lima claro), sem biblioteca. Tabelas com `thead` repetido (`display: table-header-group`) e `tr { break-inside: avoid }`; a capa ocupa a página 1 sozinha e a assinatura começa em página nova (`break-before: page`); as demais seções seguem corridas. Fotos em grade 2 por linha, `object-fit: cover`.
- [ ] **Step 4:** passam.
- [ ] **Step 5:** commit `relatório: HTML de impressão`.

### Task 6: Conversão em PDF, rota e imagens Docker

**Files:**
- Create: `apps/api/src/report/pdf.ts`
- Modify: `apps/api/src/app.ts` (`AppDeps.pdf?: PdfRenderer`; padrão `createChromiumRenderer(config)`; fechar no `onClose`), `apps/api/src/config.ts` (`chromiumPath?: string` de `CHROMIUM_PATH`), `apps/api/src/routes/report.ts`, `apps/api/test/helpers.ts` (`createTestContext({ pdf })`, padrão um renderer falso que devolve `Buffer.from('%PDF-fake')`)
- Modify: `apps/api/package.json` (+ `playwright-core` `1.63.0`, exata, igual a `@playwright/test` do site), `apps/api/Dockerfile`, `apps/api/Dockerfile.dev`, `README.md`, `.env.example`
- Test: `apps/api/test/report-route.test.ts`, `apps/api/test/report-pdf.test.ts`

**Interfaces:**
- Consumes: `buildReportData` (Task 4), `renderReportHtml`, `reportFooterTemplate` (Task 5), `periodFileTag` (Task 3).
- Produces:
  ```ts
  export interface PdfRenderer { render(html: string, opts: { footerTemplate: string }): Promise<Buffer>; close(): Promise<void> }
  export class ReportBusyError extends Error {}
  export function createChromiumRenderer(opts: { executablePath?: string; maxConcurrent?: number /*2*/; timeoutMs?: number /*30000*/ }): PdfRenderer;
  ```
  Abre o Chromium só na primeira chamada e reaproveita; um contexto/página novo por geração, fechado no fim; terceira geração simultânea → `ReportBusyError` imediato; geração que passar do tempo → `ReportBusyError`; se o navegador cair, a próxima chamada reabre. `page.pdf({ format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate, preferCSSPageSize: true })`.
- Produces: `GET /api/projects/:projectId/report.pdf?periodo=…` → 200 `application/pdf`, `Content-Disposition: attachment; filename="UTM-<código>-relatorio-<tag>.pdf"`; 400 `invalid_period`; 404 sem acesso; 503 `report_busy` com a mensagem das Global Constraints.

- [ ] **Step 1: testes que falham**
  - `report-route.test.ts` (renderer falso): cliente A gera novembro → 200, tipo e nome de arquivo exatos, corpo `%PDF-fake`; o HTML recebido pelo renderer contém o nome do projeto; `periodo=xyz` → 400; cliente B → 404; renderer falso que lança `ReportBusyError` → 503 com `code: 'report_busy'` e a mensagem exata; sem login → 401.
  - `report-pdf.test.ts` (Chromium real, `createChromiumRenderer({})`): renderiza um HTML de 3 páginas → buffer começa com `%PDF-` e tem mais de 3 KB; três `render` simultâneos com `maxConcurrent: 2` → exatamente um rejeita com `ReportBusyError`; `timeoutMs: 1` → rejeita com `ReportBusyError`; `close()` e um novo `render` funciona.
- [ ] **Step 2:** rodar → falham.
- [ ] **Step 3:** implementar. Docker: nas duas imagens da API, depois do `pnpm install`, `ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright` e `RUN pnpm --filter @tony/api exec playwright-core install --with-deps --only-shell chromium` (na imagem de produção, no estágio final). README: seção curta "Relatório PDF" (Chromium vem na imagem; fora do Docker o `playwright-core` usa o Chromium do Playwright instalado na máquina, ou `CHROMIUM_PATH`). `.env.example`: `# CHROMIUM_PATH=` comentado.
- [ ] **Step 4:** passam; `pnpm typecheck` limpo; `pnpm --filter @tony/api build` ok.
- [ ] **Step 5:** commit `relatório: geração do PDF com Chromium e rota`.

### Task 7: Janela "Relatório PDF" no site

**Files:**
- Create: `apps/web/src/report/ReportButton.tsx`, `apps/web/src/report/ReportDialog.tsx`, `apps/web/src/report/report.test.tsx`
- Modify: `apps/web/src/client/data/DataHeader.tsx` (botão ao lado de "Planilha"), `apps/web/src/admin/projects/ProjectLayout.tsx` (botão no cabeçalho, ao lado de "Editar dados"), `apps/web/src/lib/query-keys.ts`
- Modify: um teste e2e existente do modo Dados em `apps/web/e2e/` (novo caso)

**Interfaces:**
- Consumes: `GET /api/projects/:id/report/periods`, `GET /api/projects/:id/report.pdf` (Tasks 3 e 6).
- Produces: `<ReportButton projectId={string} />`.

- [ ] **Step 1: testes que falham** (`report.test.tsx`, MSW)
  - clicar `Relatório PDF` abre o diálogo `Relatório PDF` com rádio `Mês` marcado, seletor com os meses vindos da API formatados (`novembro de 2026` selecionado = `default`) e rádio `Desde o início (até hoje)`.
  - `Gerar PDF` faz GET em `report.pdf?periodo=2026-11`, o botão mostra `Gerando…` e fica desabilitado; na resposta, dispara o download com o nome do `Content-Disposition` e fecha o diálogo.
  - escolher `Desde o início` → `periodo=inicio`.
  - resposta 503 → mostra `Muitos relatórios sendo gerados agora; tente de novo em alguns segundos.` dentro do diálogo e o botão volta a `Gerar PDF`; falha de rede → `Sem conexão. Verifique a internet e tente de novo.`
  - `Cancelar` fecha sem requisitar o PDF.
- [ ] **Step 2:** `pnpm vitest run --project web report` → falham.
- [ ] **Step 3:** implementar. Download com `fetch(url, { credentials: 'include' })` → `blob()` → `URL.createObjectURL` + `<a download>` temporário → `revokeObjectURL`. Erros JSON lidos como no `api()` de `lib/api.ts`. Meses formatados com `Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })`.
- [ ] **Step 4:** passam. E2E: no modo Dados como `cliente@demo.local`, abrir o diálogo, `Gerar PDF`, `page.waitForEvent('download')` → nome casa `/^UTM-.+-relatorio-\d{4}-\d{2}\.pdf$/` e o arquivo começa com `%PDF-`. Rodar `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm --filter @tony/web e2e` → todos passam.
- [ ] **Step 5:** commit `relatório: janela de geração no modo Dados e no painel`.
