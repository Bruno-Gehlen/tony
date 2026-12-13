# Fase 1 · Parte 1: Fundação e API (plano de implementação)

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas de seleção (`- [ ]`) para acompanhamento.

**Objetivo:** entregar o monorepo, o cálculo de progresso compartilhado e a API completa da Fase 1, testada contra um Postgres real. É sobre ela que o painel da fábrica (Parte 2) e a tela do cliente (Parte 3) serão construídos.

**Arquitetura:**
- **Monorepo pnpm.** `packages/shared` guarda as funções de cálculo, os tipos, os schemas Zod e os dados da usina de demonstração. `apps/api` é uma API Fastify sobre Postgres 16 (Drizzle).
- **Sessão** em cookie `httpOnly`.
- **Tempo real** por SSE, alimentado por `LISTEN/NOTIFY`.
- **Arquivos** em storage S3 com URL assinada.
- **Registro de mudanças.** Toda alteração de item passa por um único serviço, `recordChanges`. Ele grava o evento (só inserção), atualiza o feed e o snapshot do dia e avisa o tempo real.

**Stack:** Node 22, pnpm 10, TypeScript, Vitest 5, Fastify 5 com fastify-type-provider-zod 7, Zod 4, Drizzle ORM 0.45 e drizzle-kit, `pg`, argon2, @fastify/cookie, @fastify/rate-limit, @fastify/multipart, @aws-sdk/client-s3 com s3-request-presigner, sharp, nodemailer, exceljs, pg-boss, tsup.

**Spec:** `docs/superpowers/specs/2026-12-13-plataforma-utm-design.md`. Os esboços aprovados estão em `docs/superpowers/specs/2026-12-13-plataforma-utm/`.

**Fora desta parte:**
- **Parte 2:** front-end base e painel da fábrica.
- **Parte 3:** tela do cliente (holograma, dados, fotos, documentos) e o pacote `demo-model`.
- **Fase 3:** e-mail diário, PDF e Gantt detalhado.

## Restrições globais

- Node 22 e pnpm 10 com workspaces. TypeScript `strict`. ESM (`"type": "module"`) em todos os pacotes.
- Postgres 16. Datas sem hora são colunas `date` e trafegam como string `YYYY-MM-DD` (`IsoDate`). Instantes são `timestamptz` e trafegam em ISO 8601 UTC.
- "Hoje" é sempre o dia em `America/Sao_Paulo`, calculado por `todayInSaoPaulo(clock())`, nunca em UTC.
- Percentuais são guardados e calculados sem arredondar. O arredondamento acontece só na exibição, com `Math.round` (54,5 → 55).
- Todo cálculo de progresso usa `packages/shared/src/progress.ts`. A API não reimplementa nenhuma fórmula.
- Pesos padrão das etapas:
  - Equipamento: Projeto 10, Fabricação 35, Transporte 5, Montagem em campo 40, Testes 10.
  - Obra civil: Projeto 10, Fundação 20, Estrutura metálica 30, Cobertura 25, Fechamento e piso 15.
- Situação pelo desvio: ≤ 0 d é `on_track` (No prazo); 1 a 5 d é `attention` (Atenção); > 5 d é `late` (Atrasado).
- Os pesos usam critério técnico da fábrica. A API e os textos nunca chamam o % de "medição".
- Erros no formato `{ "error": { "code": string, "message": string, "fields"?: Record<string,string> } }`, sempre com mensagem em pt-BR.
- Recurso de projeto que o usuário não pode ver responde **404**, nunca 403. Vale para stream, fotos, documentos, planilha e histórico. Quem vê o projeto mas não tem permissão para a ação recebe 403.
- Nota com `visibility = 'internal'` nunca chega ao papel `client`: nem em resposta, nem no feed, no evento de tempo real ou na planilha.
- Senhas com argon2id, mínimo de 10 caracteres.
- Sessão no cookie `tony_sid`, com `HttpOnly; SameSite=Lax; Path=/; Secure`. O `Secure` só é desligado com `COOKIE_SECURE=false`.
- Toda requisição que não seja GET/HEAD exige o cabeçalho `X-Requested-With: tony`. Sem ele: 403 `csrf`.
- Arquivos só por URL assinada válida por 10 min, emitida depois da checagem de permissão.
- Janela do feed: 30 min. Janela do desfazer no servidor: 60 s (o aviso no front dura 10 s). Heartbeat do SSE: 25 s.
- Nenhum identificador de modelo de IA no código, nos commits ou nos documentos.

## Foco da revisão

Cinco situações que a spec implica, que nenhum teste "natural" cobre e que mais podem atingir uma pessoa real. Cada uma tem um teste na tarefa dona do código.

1. **Dois líderes no mesmo item, e "Desfazer" depois que outra pessoa já mudou o valor.** O desfazer não pode apagar a mudança do outro: responde 409 com o nome de quem mudou, e o histórico guarda as duas mudanças. (Tarefa 8)
2. **Virada do dia.** Às 22h30 de Brasília já é o dia seguinte em UTC. Data realizada automática, snapshot do dia e "dias que faltam" usam o dia de Brasília. (Tarefas 1 e 7)
3. **Estrutura incompleta:** item sem etapas, zona sem itens, item com peso 0, pesos de etapa que não somam 100. O cálculo devolve `null` (exibido "—"), nunca `NaN`. O planejamento recusa soma ≠ 100 e diz qual item. (Tarefas 1 e 6)
4. **Cliente tentando adivinhar o ID de outro projeto** em qualquer rota: projeto, stream, foto, documento, planilha ou histórico. A resposta é sempre 404. (Tarefas 5, 10, 11 e 13)
5. **Sinal ruim na obra:** o mesmo PATCH reenviado depois de um timeout, ou a confirmação de foto enviada duas vezes. Nada pode duplicar: nem evento, nem entrada de feed, nem foto. (Tarefas 7 e 11)

---

## Estrutura de arquivos

```
package.json, pnpm-workspace.yaml, tsconfig.base.json, vitest.config.ts, .nvmrc, .env.example
infra/docker-compose.yml                Postgres 16, MinIO (+ criação do bucket), Mailpit
packages/shared/
  src/index.ts                          reexporta tudo
  src/dates.ts                          IsoDate e funções de data (fuso de Brasília)
  src/constants.ts                      modelos de etapa, estados visuais, situação, rótulos pt-BR
  src/progress.ts                       cálculo de item/zona/projeto, previsto, desvio, situação
  src/demo.ts                           dados da usina de demonstração (os dos esboços)
  src/api/*.ts                          schemas Zod de entrada e saída por área (auth, admin, structure, editing, overview, files)
  test/*.test.ts
apps/api/
  src/config.ts                         leitura do ambiente (Zod)
  src/app.ts                            buildApp(deps): monta plugins e rotas
  src/server.ts                         inicialização real (migra, bus pg, S3, SMTP, agendador, listen)
  src/errors.ts                         AppError, httpError(), tratador de erro
  src/db/schema.ts | client.ts | migrate.ts | templates.ts
  drizzle/                              migrações SQL geradas pelo drizzle-kit
  src/auth/passwords.ts | sessions.ts | tokens.ts | plugin.ts | routes.ts
  src/access/guard.ts                   loadProject(), projectIdOf(), requireRole()
  src/mail/mailer.ts
  src/realtime/bus.ts | pg-bus.ts | stream.ts
  src/storage/storage.ts | s3.ts | memory.ts
  src/services/changes.ts | feed.ts | snapshots.ts | project-data.ts | stages.ts | tasks.ts | history.ts | planning.ts | kpis.ts | curve.ts | photos.ts | documents.ts
  src/routes/admin.ts | structure.ts | editing.ts | history.ts | reading.ts | files.ts | milestones.ts | pendings.ts | spreadsheet.ts | baseline.ts
  src/export/xlsx.ts | planning-io.ts
  src/jobs/daily-snapshots.ts | scheduler.ts
  src/seed/insert.ts | demo.ts | cli.ts
  test/global-setup.ts | helpers.ts | factories.ts | *.test.ts
  Dockerfile, tsup.config.ts, drizzle.config.ts
```

Cada arquivo de `routes/` só traduz HTTP: valida a entrada, chama `loadProject` e o serviço, e formata a saída. As regras ficam em `services/`.

---

### Tarefa 1: Monorepo e `@tony/shared` (datas, cálculo e dados de demonstração)

**Arquivos:**
- Criar: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `vitest.config.ts`, `.nvmrc` (`22`)
- Criar: `packages/shared/package.json` (`"name": "@tony/shared"`, `"exports": { ".": "./src/index.ts" }`), `packages/shared/tsconfig.json`
- Criar: `packages/shared/src/{index,dates,constants,progress,demo}.ts`
- Testar: `packages/shared/test/dates.test.ts`, `packages/shared/test/progress.test.ts`

**Interfaces:**
- Produz (`dates.ts`):
  - `type IsoDate = string`
  - `todayInSaoPaulo(now?: Date): IsoDate`
  - `daysBetween(from: IsoDate, to: IsoDate): number`: `to − from`, em dias inteiros
  - `addDays(d: IsoDate, n: number): IsoDate`
  - `maxDate(...d: (IsoDate|null)[]): IsoDate|null` e `minDate(...)`
  - `formatBR(d: IsoDate): string`: `dd/mm/aaaa`
  - `parseDateLoose(s: string|number|Date): IsoDate|null`: aceita `dd/mm/aaaa`, `YYYY-MM-DD`, `Date` e número serial do Excel
- Produz (`constants.ts`):
  - `type VisualState = 'outline'|'translucent'|'assembling'|'assembled'|'tested'`
  - `type Situation = 'on_track'|'attention'|'late'`
  - `type ItemKind = 'equipment'|'civil'`
  - `ATTENTION_MAX_DAYS = 5`
  - `interface TemplateStage { name: string; weight: number; visual: Exclude<VisualState,'tested'>; isField: boolean }`
  - `STAGE_TEMPLATES: Record<ItemKind, { name: string; stages: TemplateStage[] }>`
  - `SITUATION_LABEL`, `VISUAL_LABEL`, `PROJECT_STATUS_LABEL`
  - `type ProjectStatus = 'design'|'manufacturing'|'assembly'|'testing'|'delivered'`
- Produz (`progress.ts`):
  - `interface StageCalc { weight: number; percent: number; plannedStart: IsoDate|null; plannedEnd: IsoDate|null; forecastEnd: IsoDate|null; actualStart: IsoDate|null; actualEnd: IsoDate|null; visual: Exclude<VisualState,'tested'>; isField: boolean }`
  - `interface ItemCalc { id: string; zoneId: string; kind: ItemKind; weight: number; stages: StageCalc[] }`
  - `itemPercent(stages): number|null`
  - `plannedPercentAt(stages, date: IsoDate): number|null`
  - `weightedAverage(parts: {value: number|null; weight: number}[]): number|null`
  - `currentStageIndex(stages): number|null`
  - `itemVisualState(stages): VisualState`
  - `itemForecastEnd(stages): IsoDate|null`
  - `itemDeviationDays(stages): number|null`
  - `situationOf(days: number|null): Situation|null`
  - `displayPercent(v: number|null): string`
  - `interface ItemSummary { id; percent; plannedPercent; currentStage: number|null; visual; forecastEnd; deviationDays; situation }`
  - `interface ZoneSummary { id; percent; plannedPercent; itemCount }`
  - `interface ProjectSummary { percent; plannedPercent; items: ItemSummary[]; zones: ZoneSummary[]; forecastDelivery: IsoDate|null; deliveryDeviationDays: number|null; daysLeft: number|null }`
  - `summarizeProject(input: { items: ItemCalc[]; zones: {id: string}[]; finalMilestoneDate: IsoDate|null; contractDelivery: IsoDate|null; today: IsoDate }): ProjectSummary`
- Produz (`demo.ts`):
  - `interface DemoItem { tag; name; zone: string /*código*/; kind: ItemKind; weight: number; current: number /*0–4, ou 5 = tudo concluído*/; currentPercent: number; forecastEnd: IsoDate; plannedEnd: IsoDate; done?: string[]; todo?: string[] }`
  - `interface DemoProjectData { code; name; city; state; contractDate; contractDelivery; status: ProjectStatus; zones: {code; name; position}[]; items: DemoItem[]; milestones: {name; plannedDate; forecastDate: IsoDate|null; actualDate: IsoDate|null; note: string}[]; pendings: {title; owner; dueDate; status: 'open'|'done'; note: string}[] }`
  - `DEMO_PROJECT: DemoProjectData`
  - `buildDemoStages(item: DemoItem): (StageCalc & { name: string; position: number })[]`
  - `demoItemCalc(item: DemoItem): ItemCalc`, com `id = tag` e `zoneId = código da zona`

**Regras que o código precisa seguir (da spec §7.2–7.3):**
- `itemPercent = Σ(peso × %) / Σ(peso)`. É igual a `/100` quando os pesos somam 100. Se não há etapas ou Σpeso = 0, devolve `null`.
- `weightedAverage` ignora partes com `value === null` ou peso 0. Se não sobra nada, devolve `null`.
  - Zona: média dos itens da zona, ponderada pelo peso do item.
  - Projeto: média de todos os itens, ponderada pelo peso do item.
- `plannedPercentAt`: cada etapa avança linearmente por dias. Antes de `plannedStart` vale 0; a partir de `plannedEnd`, 100. Etapa sem datas conta 0. A soma ponderada é a mesma de `itemPercent`.
- `currentStageIndex`: primeira etapa com `percent < 100`. Se todas estão em 100, `null`.
- `itemVisualState`: se `currentStageIndex` é `null`, `'tested'`; senão, `stages[i].visual`.
- `itemForecastEnd`: na última etapa, `actualEnd ?? forecastEnd ?? plannedEnd`.
- `itemDeviationDays`: `daysBetween(última.plannedEnd, itemForecastEnd)`. `null` se faltar alguma data.
- `situationOf`: `null` vira `null`; ≤ 0 é `on_track`; ≤ 5 é `attention`; acima disso, `late`.
- Entrega e prazo:
  - `forecastDelivery`: a maior data entre as previsões dos itens e `finalMilestoneDate`.
  - `deliveryDeviationDays`: `forecastDelivery − contractDelivery`.
  - `daysLeft`: `forecastDelivery − today`.
- `displayPercent(null)` → `'—'`. Senão, `String(Math.round(v))`.
- Visual dos modelos, por posição:
  - Equipamento: `outline, outline, translucent, assembling, assembled`; `isField` = `false, false, false, true, true`.
  - Obra civil: os mesmos visuais por posição; `isField` = `false, true, true, true, true`.

**`DEMO_PROJECT`** (dados dos esboços; copiar exatamente):
- `code '0427'`, `name 'UTM Cliente Exemplo'`, `city 'Cidade Exemplo'`, `state 'SP'`, `contractDate '2026-06-02'`, `contractDelivery '2027-03-15'`, `status 'assembly'`.
- Zonas:
  - `Z0` Obra civil · galpão (0)
  - `Z1` Recepção (1)
  - `Z2` Abertura e peneiramento (2)
  - `Z3` Catação (3)
  - `Z4` Prensagem · plástico (4)
  - `Z5` Rejeito (5)
- Itens, no formato `tag · nome · zona · tipo · peso · current · currentPercent · forecastEnd · plannedEnd`:

  ```
  CIV-01 · Galpão de triagem · Z0 · civil · 3 · 4 · 40 · 2026-12-28 · 2026-12-20
  MR-01  · Moega de recepção · Z1 · equipment · 1 · 5 · 0  · 2026-12-04 · 2026-12-05
  EA-01  · Esteira de alimentação · Z1 · equipment · 1 · 4 · 30 · 2027-01-02 · 2027-01-02
  RS-01  · Rasga-sacos · Z2 · equipment · 1 · 3 · 80 · 2027-01-08 · 2027-01-08
  PR-01  · Peneira rotativa (trommel) · Z2 · equipment · 1 · 3 · 45 · 2027-01-18 · 2027-01-15
  CT-01  · Cabine de triagem · Z3 · equipment · 1 · 3 · 60 · 2027-01-25 · 2027-01-20
  EC-01  · Esteira de catação · Z3 · equipment · 1 · 3 · 30 · 2027-01-28 · 2027-01-28
  BR-01  · Baias de recicláveis · Z3 · equipment · 1 · 1 · 70 · 2027-02-12 · 2027-02-05
  SM-01  · Separador magnético (overband) · Z3 · equipment · 1 · 2 · 50 · 2027-01-30 · 2027-01-30
  EP-01  · Esteira da prensa · Z4 · equipment · 1 · 2 · 0  · 2027-02-05 · 2027-02-05
  PE-01  · Prensa enfardadeira · Z4 · equipment · 1 · 1 · 40 · 2027-02-12 · 2027-02-12
  ER-01  · Esteira de rejeito · Z5 · equipment · 1 · 1 · 80 · 2027-02-15 · 2027-02-15
  CR-01  · Contêiner de rejeito · Z5 · equipment · 1 · 1 · 0  · 2027-02-19 · 2027-02-19
  ```

- Listas `done`/`todo`, copiadas de `esboco-02-holograma-e-dados.html` (ITEMS):
  - CIV-01, PR-01 e CT-01: as listas desses três itens no esboço.
  - BR-01: `todo ['Escada de acesso']`.
- Marcos (nome · planejada · previsão · realizada · obs.):
  - Contrato assinado · 2026-06-02 · null · 2026-06-02
  - Projeto executivo aprovado · 2026-07-10 · null · 2026-07-08
  - Início da obra civil · 2026-08-03 · null · 2026-08-05
  - Estrutura do galpão concluída · 2026-10-18 · null · 2026-10-25 · "7 dias depois do previsto"
  - Início da montagem em campo · 2026-11-16 · null · 2026-11-16
  - Montagem concluída · 2027-02-05 · 2027-02-12 · null · "em risco: cabine e baias"
  - Testes e comissionamento · 2027-02-26 · 2027-02-26 · null
  - Entrega e operação assistida · 2027-03-15 · 2027-03-19 · null
- Pendências (título · responsável · prazo · situação · obs.):
  - Ligação de energia em média tensão · Prefeitura + concessionária de energia · 2026-12-20 · open
  - Licença de operação (órgão ambiental) · Prefeitura · 2027-02-15 · open · "Protocolada em 28/11 · em análise"
  - Acesso viário para carretas · Prefeitura · 2026-11-28 · done · "Concluído pela prefeitura"

**`buildDemoStages`.** O algoritmo não sai das assinaturas, então vai descrito aqui. Recuos em dias a partir do fim de cada etapa:
- `BACK_EQ = [65, 35, 28, 7, 0]`
- `BACK_CIV = [120, 90, 50, 20, 0]`

Para cada etapa `i`:

```
plannedEnd_i  = addDays(item.plannedEnd,  -BACK[i])
plannedStart_i = i === 0 ? addDays(plannedEnd_0, -30) : plannedEnd_{i-1}
datePrev_i    = addDays(item.forecastEnd, -BACK[i])
percent_i     = i < current ? 100 : i === current ? currentPercent : 0
actualEnd_i   = percent_i === 100 ? datePrev_i : null
forecastEnd_i = percent_i === 100 ? null : datePrev_i
actualStart_i = percent_i > 0 ? (i === 0 ? plannedStart_0 : datePrev_{i-1}) : null
```

- [ ] **Passo 1: monorepo.**
  - Raiz `package.json`, com `"private": true`, `"packageManager": "pnpm@10.28.0"`, `"engines": {"node": ">=22"}` e os scripts:
    - `test` = `vitest run`
    - `typecheck` = `pnpm -r typecheck`
  - `pnpm-workspace.yaml` com `apps/*` e `packages/*`.
  - `tsconfig.base.json` com `strict`, `target ES2023`, `module/moduleResolution NodeNext`, `noUncheckedIndexedAccess` e `skipLibCheck`.
  - `vitest.config.ts` com `test.projects: ['packages/*', 'apps/*']`.
  - Dependências de desenvolvimento na raiz: `typescript`, `vitest` e `@types/node`. Se algum pacote de tipos não funcionar com o TypeScript 7, fixe `typescript@~5.9`.

- [ ] **Passo 2: escrever os testes que falham.**

```ts
// packages/shared/test/dates.test.ts
it('hoje é o dia de Brasília, não o de UTC', () => {
  expect(todayInSaoPaulo(new Date('2026-12-14T01:30:00Z'))).toBe('2026-12-13');
  expect(todayInSaoPaulo(new Date('2026-12-14T03:00:00Z'))).toBe('2026-12-14');
});
it('diferença e soma de dias', () => {
  expect(daysBetween('2026-12-20', '2026-12-28')).toBe(8);
  expect(addDays('2027-03-15', 4)).toBe('2027-03-19');
  expect(daysBetween('2026-12-13', '2027-03-19')).toBe(96);
});
it('formatos', () => {
  expect(formatBR('2027-01-05')).toBe('05/01/2027');
  expect(parseDateLoose('05/01/2027')).toBe('2027-01-05');
  expect(parseDateLoose(46392)).toBe('2027-01-05'); // serial do Excel
  expect(parseDateLoose('31/02/2027')).toBeNull();
});
```

```ts
// packages/shared/test/progress.test.ts — usa DEMO_PROJECT e demoItemCalc
const item = (tag: string) => demoItemCalc(DEMO_PROJECT.items.find(i => i.tag === tag)!);
const summary = summarizeProject({
  items: DEMO_PROJECT.items.map(demoItemCalc),
  zones: DEMO_PROJECT.zones.map(z => ({ id: z.code })),
  finalMilestoneDate: '2027-03-19', contractDelivery: '2027-03-15', today: '2026-12-13',
});
it('% dos itens dos esboços', () => {
  expect(itemPercent(item('CT-01').stages)).toBe(74);
  expect(itemPercent(item('EC-01').stages)).toBe(62);
  expect(itemPercent(item('BR-01').stages)).toBe(34.5);
  expect(itemPercent(item('CIV-01').stages)).toBe(91);
  expect(itemPercent(item('MR-01').stages)).toBe(100);
  expect(itemPercent(item('CR-01').stages)).toBe(10);
});
it('zona e projeto', () => {
  const z3 = summary.zones.find(z => z.id === 'Z3')!;
  expect(z3.percent).toBe(54.5);
  expect(displayPercent(z3.percent)).toBe('55');
  expect(displayPercent(summary.percent)).toBe('63');
});
it('desvio e situação', () => {
  const by = (t: string) => summary.items.find(i => i.id === t)!;
  expect([by('CIV-01').deviationDays, by('CIV-01').situation]).toEqual([8, 'late']);
  expect([by('PR-01').deviationDays, by('PR-01').situation]).toEqual([3, 'attention']);
  expect([by('CT-01').deviationDays, by('CT-01').situation]).toEqual([5, 'attention']);
  expect([by('BR-01').deviationDays, by('BR-01').situation]).toEqual([7, 'late']);
  expect([by('MR-01').deviationDays, by('MR-01').situation]).toEqual([-1, 'on_track']);
});
it('entrega', () => {
  expect(summary.forecastDelivery).toBe('2027-03-19');
  expect(summary.deliveryDeviationDays).toBe(4);
  expect(summary.daysLeft).toBe(96);
});
it('estado visual', () => {
  expect(itemVisualState(item('MR-01').stages)).toBe('tested');
  expect(itemVisualState(item('EA-01').stages)).toBe('assembled');
  expect(itemVisualState(item('CT-01').stages)).toBe('assembling');
  expect(itemVisualState(item('SM-01').stages)).toBe('translucent');
  expect(itemVisualState(item('BR-01').stages)).toBe('outline');
});
it('planejado linear', () => {
  const s = [{ ...item('CT-01').stages[0]!, weight: 100, plannedStart: '2026-12-01', plannedEnd: '2026-12-11' }];
  expect(plannedPercentAt(s, '2026-11-30')).toBe(0);
  expect(plannedPercentAt(s, '2026-12-06')).toBe(50);
  expect(plannedPercentAt(s, '2026-12-20')).toBe(100);
});
it('estrutura incompleta nunca dá NaN', () => {
  expect(itemPercent([])).toBeNull();
  expect(weightedAverage([{ value: null, weight: 1 }, { value: 80, weight: 0 }])).toBeNull();
  expect(displayPercent(null)).toBe('—');
  const s = summarizeProject({ items: [], zones: [{ id: 'Z9' }], finalMilestoneDate: null, contractDelivery: null, today: '2026-12-13' });
  expect(s.percent).toBeNull();
  expect(s.zones[0]!.percent).toBeNull();
  expect(s.forecastDelivery).toBeNull();
});
```

- [ ] **Passo 3: rodar e ver falhar.** Rode `pnpm install && pnpm vitest run packages/shared`. Deve falhar com "Failed to resolve import" ou com as funções não definidas.

- [ ] **Passo 4: implementar `dates.ts`, `constants.ts`, `progress.ts` e `demo.ts`** com as regras acima. `todayInSaoPaulo` usa `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })`. As contas de dia usam `Date.UTC`.

- [ ] **Passo 5: rodar e ver passar.** Rode `pnpm vitest run packages/shared`. Todos os testes devem passar.

- [ ] **Passo 6: commit.** `git add -A && git commit -m "feat(shared): datas, cálculo de progresso e dados de demonstração"`

---

### Tarefa 2: Infra local, esqueleto da API e esquema do banco

**Arquivos:**
- Criar: `infra/docker-compose.yml`, `.env.example`
- Criar: `apps/api/{package.json,tsconfig.json,drizzle.config.ts,tsup.config.ts,Dockerfile}`
- Criar: `apps/api/src/{config,errors,app,server}.ts`, `apps/api/src/db/{schema,client,migrate,templates}.ts`, `apps/api/src/realtime/bus.ts`, `apps/api/drizzle/*` (gerado)
- Criar: `apps/api/test/{global-setup,helpers}.ts`, `apps/api/vitest.config.ts`
- Testar: `apps/api/test/health.test.ts`
- Modificar: `README.md` (como subir o ambiente e rodar os testes)

**Interfaces:**
- Produz:
  - `loadConfig(env = process.env): Config`, onde `Config = { databaseUrl; webOrigin; port; cookieSecure: boolean; s3: {endpoint; region; bucket; accessKey; secretKey; forcePathStyle: boolean}; smtpUrl; mailFrom; nodeEnv }`.
  - `createDb(url: string): { db: Db; pool: pg.Pool }`, com `Db = NodePgDatabase<typeof schema>`.
  - `runMigrations(db: Db): Promise<void>`
  - `ensureStageTemplates(db: Db): Promise<void>`: faz upsert de `STAGE_TEMPLATES` em `stage_templates` pela chave `key`.
  - `class AppError extends Error { status; code; fields? }`
  - `httpError(status: number, code: string, message: string, fields?: Record<string,string>): AppError`
  - `interface RealtimeEvent { type: 'item'|'structure'|'feed'|'photos'|'documents'|'milestones'|'pendings'|'project'; itemId?: string; audience: 'all'|'internal' }`
  - `interface Bus { publish(projectId: string, e: RealtimeEvent): Promise<void>; subscribe(projectId: string, fn: (e: RealtimeEvent) => void): () => void; close(): Promise<void> }`
  - `createLocalBus(): Bus`
  - `interface AppDeps { config: Config; db: Db; clock?: () => Date; bus?: Bus; mailer?: Mailer; storage?: Storage }`. `Mailer` e `Storage` chegam nas Tarefas 4 e 11; até lá ficam opcionais.
  - `buildApp(deps: AppDeps): Promise<FastifyInstance>`, que decora a instância com `app.deps` (com `clock` e `bus` sempre preenchidos).
- Testes:
  - `createTestContext(): Promise<TestContext>`, com `TestContext = { app; db; clock: { now: Date; set(iso: string): void; advance(ms: number): void }; bus: Bus; close(): Promise<void> }`. A Tarefa 4 acrescenta `mail` e a Tarefa 11, `storage`.
  - O relógio começa em `2026-12-13T15:00:00Z`.
  - Antes de cada teste, `TRUNCATE ... RESTART IDENTITY CASCADE` em todas as tabelas, seguido de `ensureStageTemplates`.

**Tabelas** (`schema.ts`; ids `uuid` com `defaultRandom()`, salvo indicação; todas com `created_at timestamptz default now()`):

| Tabela | Colunas |
|---|---|
| `organizations` | id, name, kind `'factory'\|'client'`, cnpj null |
| `users` | id, org_id→organizations, name, email (índice único em `lower(email)`), password_hash null, role `'admin'\|'leader'\|'client'`, job_title null, active bool default true, daily_digest bool default true |
| `sessions` | id text pk (sha256 hex do token), user_id→users on delete cascade, expires_at |
| `auth_tokens` | id text pk (sha256 hex), user_id, purpose `'invite'\|'reset'`, expires_at, used_at null |
| `projects` | id, code text único, name, city, state char(2), contract_date date, contract_delivery date, status (ProjectStatus) default 'design', show_demo_model bool default true |
| `project_access` | project_id, org_id; pk composta |
| `project_leaders` | project_id, user_id; pk composta |
| `stage_templates` | id, key text único (`equipment`\|`civil`), name, stages jsonb (`TemplateStage[]`) |
| `zones` | id, project_id on delete cascade, code, name, position int; único (project_id, code) |
| `items` | id, project_id, zone_id→zones, tag, name, kind, weight double precision default 1, position int; único (project_id, tag) |
| `item_stages` | id, item_id on delete cascade, position int, name, weight int, percent int default 0 (check 0–100), planned_start date null, planned_end date null, forecast_end date null, actual_start date null, actual_end date null, visual text, is_field bool |
| `checklist_tasks` | id, item_id on delete cascade, text, done bool default false, done_at timestamptz null, done_by uuid null, position int, created_by uuid |
| `item_notes` | id, item_id on delete cascade, text, visibility `'client'\|'internal'`, author_id |
| `photos` | id, project_id, item_id null, status `'pending'\|'ready'`, original_key, thumb_key null, medium_key null, content_type, size_bytes int, caption null, origin `'factory'\|'site'` null, taken_at timestamptz null, uploaded_by |
| `documents` | id, project_id, status `'pending'\|'ready'`, name, category `'contrato'\|'art'\|'licenca'\|'manual'\|'relatorio'\|'outro'`, storage_key, content_type, size_bytes bigint, uploaded_by |
| `milestones` | id, project_id, name, planned_date date, forecast_date date null, actual_date date null, note text default '', position int |
| `client_pendings` | id, project_id, title, owner, due_date date, status `'open'\|'done'`, note text default '' |
| `change_events` | id bigserial pk, project_id, item_id null, entity `'stage'\|'task'\|'note'\|'photo'`, entity_id uuid, field text, before jsonb, after jsonb, meta jsonb default '{}', user_id, at timestamptz, reverts_event_id bigint null. **Sem update nem delete no código.** |
| `feed_entries` | id, project_id, item_id, user_id, started_at, ended_at, summary text, client_note text null, event_ids bigint[] |
| `progress_snapshots` | project_id, date date, scope `'project'\|'zone'\|'item'`, scope_id uuid, actual double null, planned double null, source `'auto'\|'manual'`; pk (project_id, date, scope, scope_id) |

**docker-compose:**
- `postgres:16`: usuário/senha/banco `tony`, porta 5432.
- `minio/minio`: portas 9000 e 9001, credenciais `tony`/`tony-minio-secret`.
- Serviço `minio-init` com `minio/mc`, que cria o bucket `tony`.
- `axllent/mailpit`: SMTP na 1025, interface na 8025.

`.env.example` traz os valores correspondentes, com `WEB_ORIGIN=http://localhost:5173` e `COOKIE_SECURE=false`.

- [ ] **Passo 1: escrever o teste que falha.**

```ts
// apps/api/test/health.test.ts
it('GET /api/health responde e alcança o banco', async () => {
  const t = await createTestContext();
  const r = await t.app.inject({ method: 'GET', url: '/api/health' });
  expect(r.statusCode).toBe(200);
  expect(r.json()).toEqual({ ok: true, db: true });
  await t.close();
});
it('migração criou todas as tabelas e os modelos de etapa', async () => {
  const t = await createTestContext();
  const { rows } = await t.db.execute(sql`select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name in ('organizations','users','sessions','auth_tokens','projects','project_access','project_leaders','stage_templates','zones','items','item_stages','checklist_tasks','item_notes','photos','documents','milestones','client_pendings','change_events','feed_entries','progress_snapshots')`);
  expect(rows[0].n).toBe(20);
  const tpl = await t.db.select().from(stageTemplates);
  expect(tpl.map(x => x.key).sort()).toEqual(['civil', 'equipment']);
  await t.close();
});
it('erro desconhecido vira 404 no formato padrão', async () => {
  const t = await createTestContext();
  const r = await t.app.inject({ method: 'GET', url: '/api/nao-existe' });
  expect(r.statusCode).toBe(404);
  expect(r.json()).toEqual({ error: { code: 'not_found', message: 'Não encontrado.' } });
  await t.close();
});
```

- [ ] **Passo 2: subir o Postgres e ver o teste falhar.**
  - Com Docker: `docker compose -f infra/docker-compose.yml up -d postgres`.
  - Sem Docker: Postgres 16 local, com o papel `tony`/`tony` e permissão para criar bancos.
  - Rode `TEST_DATABASE_URL=postgres://tony:tony@localhost:5432/tony_test pnpm vitest run apps/api`. Deve falhar porque `createTestContext` não existe.

- [ ] **Passo 3: implementar.**
  - Implemente `schema.ts` e gere a migração com `pnpm --filter @tony/api drizzle-kit generate`.
  - Implemente `config.ts`, `client.ts`, `migrate.ts` (usa `drizzle-orm/node-postgres/migrator`) e `templates.ts`.
  - Em `errors.ts`, o tratador de erros mapeia:
    - erro de validação do Zod/Fastify → 400 `invalid` "Dados inválidos.", com `fields` por caminho;
    - `AppError` → o próprio status e código;
    - qualquer outro erro → 500 `internal` "Erro inesperado. Tente de novo.", com o log completo.
  - Em `app.ts`, inclua o `setNotFoundHandler` e a rota `GET /api/health`, que faz `select 1`.
  - `global-setup.ts`: cria `tony_test` se não existir (conectando no banco `postgres`) e roda as migrações.
  - `apps/api/vitest.config.ts`: `fileParallelism: false` e `globalSetup`.

- [ ] **Passo 4: rodar e ver passar.** Mesmo comando do Passo 2: os 3 testes devem passar.

- [ ] **Passo 5: build e Dockerfile.**
  - `tsup.config.ts`: entrada `src/server.ts`, formato `esm`, alvo `node22`, `noExternal: ['@tony/shared']`.
  - Dockerfile em duas etapas sobre `node:22-slim`: instala com `pnpm --filter @tony/api... install --frozen-lockfile`, builda e roda `node dist/server.js`.
  - `server.ts` nesta tarefa apenas carrega a config, migra, garante os modelos de etapa, chama `buildApp` com o bus local e faz `listen`. A Tarefa 14 completa a inicialização.
  - Verificação: `pnpm --filter @tony/api build` gera `apps/api/dist/server.js`.

- [ ] **Passo 6: commit.** `git commit -m "feat(api): esqueleto, esquema do banco e infra local"`

---

### Tarefa 3: Login, sessão e proteção CSRF

**Arquivos:**
- Criar: `apps/api/src/auth/{passwords,sessions,plugin,routes}.ts`, `packages/shared/src/api/auth.ts`
- Testar: `apps/api/test/auth.test.ts`

**Interfaces:**
- Consome: `AppDeps`, `httpError`, a tabela `users`.
- Produz:
  - `hashPassword(p: string): Promise<string>` e `verifyPassword(hash: string, p: string): Promise<boolean>`, com argon2id.
  - `createSession(db, userId, now: Date): Promise<string>`: devolve o token cru.
  - `findSessionUser(db, token, now): Promise<SessionUser|null>`, onde `SessionUser = { id; orgId; name; email; role: 'admin'|'leader'|'client' }`.
  - `deleteSession(db, token)` e `deleteUserSessions(db, userId)`.
  - `request.user: SessionUser | null`, preenchido pelo plugin a partir do cookie `tony_sid`.
  - `requireUser(request): SessionUser`: lança 401 `unauthenticated` "Faça login para continuar.".
  - Schemas compartilhados: `LoginBody = { email: string; password: string }` e `MeResponse = { user: SessionUser }`.
  - Rotas:
    - `POST /api/auth/login` → 200 `{ user }` e cookie;
    - `POST /api/auth/logout` → 204;
    - `GET /api/auth/me` → 200 `{ user }` ou 401.
  - Teste: `loginAs(app, user: {email}): Promise<Record<string,string>>`, que devolve os cabeçalhos `{ cookie, 'x-requested-with': 'tony' }`. A senha padrão dos testes é `SENHA_TESTE = 'senha-de-teste-123'`.

**Regras:**
- Token: 32 bytes aleatórios em base64url. No banco fica só o sha256 do token.
- Validade de 14 dias. Quando restam menos de 7, renova para 14 e reenvia o cookie.
- Cookie com `Max-Age` igual à validade.
- Login:
  - e-mail comparado em minúsculas;
  - usuário inativo, sem senha ou com senha errada recebem o mesmo 401 `bad_credentials` "E-mail ou senha incorretos.";
  - limite de 10 tentativas a cada 15 min por IP + e-mail, com `@fastify/rate-limit` na rota; depois disso, 429 `rate_limited` "Muitas tentativas. Tente de novo em alguns minutos.".
- CSRF: hook `onRequest` para todo método que não seja GET/HEAD/OPTIONS. Sem `x-requested-with: tony` → 403 `csrf` "Requisição recusada.".
- A resposta de usuário nunca inclui `password_hash`.

- [ ] **Passo 1: escrever os testes que falham.**

```ts
// cria um usuário direto no banco com hashPassword(SENHA_TESTE)
it('login certo cria sessão e /me devolve o usuário sem hash', ...)       // 200; set-cookie contém 'tony_sid=' e 'HttpOnly' e 'SameSite=Lax'; me.user.email; JSON não contém 'password'
it('e-mail com maiúsculas funciona', ...)                                   // login com 'ANA@EXEMPLO.COM' → 200
it('senha errada e usuário inativo dão a mesma resposta', ...)            // ambos 401 { code: 'bad_credentials', message: 'E-mail ou senha incorretos.' }
it('a 11ª tentativa em 15 min é bloqueada', ...)                           // 10× 401, depois 429 code 'rate_limited'
it('logout invalida a sessão', ...)                                        // depois do logout, /me → 401
it('sessão expirada não vale', ...)                                         // t.clock.advance(15 dias) → /me 401
it('sessão perto de vencer é renovada', ...)                                // advance(8 dias) → /me 200 com novo set-cookie
it('POST sem X-Requested-With é recusado', ...)                             // POST /api/auth/logout sem o cabeçalho → 403 code 'csrf'
```

- [ ] **Passo 2: rodar e ver falhar.** Rode `pnpm vitest run apps/api/test/auth.test.ts`. As rotas ainda não existem (404).
- [ ] **Passo 3: implementar** `passwords.ts`, `sessions.ts`, `plugin.ts` (com `fastify-plugin` e `@fastify/cookie`) e `routes.ts`, seguindo as regras acima.
- [ ] **Passo 4: rodar e ver passar.** Mesmo comando: todos devem passar.
- [ ] **Passo 5: commit.** `git commit -m "feat(api): login, sessão em cookie e proteção CSRF"`

---

### Tarefa 4: E-mail, convites e redefinição de senha

**Arquivos:**
- Criar: `apps/api/src/mail/mailer.ts`, `apps/api/src/auth/tokens.ts`
- Modificar: `apps/api/src/auth/routes.ts`, `apps/api/test/helpers.ts` (o contexto passa a usar o mailer em memória)
- Testar: `apps/api/test/password.test.ts`

**Interfaces:**
- Produz:
  - `interface Mailer { send(m: { to: string; subject: string; text: string }): Promise<void> }`
  - `createSmtpMailer(url: string, from: string): Mailer`, com nodemailer.
  - `createMemoryMailer(): Mailer & { sent: {to; subject; text}[] }`
  - `issueToken(db, userId, purpose: 'invite'|'reset', now): Promise<string>`. Validade: convite 7 dias, redefinição 1 hora. Emitir um token novo invalida os anteriores do mesmo propósito.
  - `consumeToken(db, raw, purpose, now): Promise<{ userId: string }>`: lança 400 `invalid_token` "Link inválido ou expirado.".
  - `sendInvite(deps: AppDeps, user: { id; name; email }): Promise<void>`
  - Rotas:
    - `POST /api/auth/password-reset/request { email }` → sempre 204;
    - `POST /api/auth/password-reset/confirm { token, password }` → 204;
    - `POST /api/auth/invite/accept { token, password }` → 200 `{ user }`, com cookie de sessão.

**Textos** (copiar exatamente):
- **Convite.**
  - Assunto: `Seu acesso ao acompanhamento da UTM`
  - Corpo:

    ```
    Olá, {nome}.

    Você recebeu acesso à plataforma de acompanhamento da obra da UTM. Para criar sua senha, abra o link abaixo (válido por 7 dias):

    {WEB_ORIGIN}/criar-senha?token={token}
    ```

- **Redefinição.**
  - Assunto: `Redefinição de senha`
  - Corpo:

    ```
    Olá, {nome}.

    Para criar uma nova senha, abra o link abaixo (válido por 1 hora):

    {WEB_ORIGIN}/redefinir-senha?token={token}

    Se você não pediu, ignore este e-mail.
    ```

- **Senha curta:** 400 `invalid` com `fields.password = 'A senha precisa ter pelo menos 10 caracteres.'`

- [ ] **Passo 1: escrever os testes que falham.**

```ts
it('pedido para e-mail desconhecido responde 204 e não envia nada', ...)        // t.mail.length === 0
it('pedido para e-mail conhecido envia link de redefinição', ...)             // 1 e-mail; text contém 'http://localhost:5173/redefinir-senha?token='
it('confirmar troca a senha e derruba as sessões antigas', ...)               // login antigo /me → 401; login com nova senha → 200
it('token usado duas vezes ou vencido é recusado', ...)                        // 2º uso → 400 invalid_token; outro token com clock.advance(61 min) → 400
it('senha curta é recusada', ...)                                               // 400 fields.password
it('aceitar convite define a senha e já entra', ...)                           // 200 com set-cookie; /me ok
```

- [ ] **Passo 2: rodar e ver falhar.** Rode `pnpm vitest run apps/api/test/password.test.ts`.
- [ ] **Passo 3: implementar** `mailer.ts`, `tokens.ts` e as três rotas.
- [ ] **Passo 4: rodar e ver passar.**
- [ ] **Passo 5: commit.** `git commit -m "feat(api): convites e redefinição de senha por e-mail"`

---

### Tarefa 5: Papéis, isolamento entre clientes e cadastros

**Arquivos:**
- Criar: `apps/api/src/access/guard.ts`, `apps/api/src/routes/admin.ts`, `apps/api/src/seed/insert.ts`, `packages/shared/src/api/admin.ts`
- Criar: `apps/api/test/factories.ts`
- Testar: `apps/api/test/access.test.ts`, `apps/api/test/admin.test.ts`

**Interfaces:**
- Consome: `requireUser`, `sendInvite`, `deleteUserSessions`, `DEMO_PROJECT` e `buildDemoStages`.
- Produz:
  - `type Access = 'read'|'write'|'admin'`
  - `loadProject(app, user: SessionUser, projectId: string, access: Access): Promise<ProjectRow>`
    - Não visível → 404.
    - Visível, mas sem o acesso pedido → 403 `forbidden` "Sem permissão para esta ação.".
    - Visibilidade: admin vê tudo; leader, se está em `project_leaders`; client, se a sua org está em `project_access`.
    - `write`: admin ou líder designado.
    - `admin`: só admin.
  - `projectIdOf(db, kind: 'zone'|'item'|'stage'|'task'|'note'|'photo'|'document'|'milestone'|'pending'|'event', id: string): Promise<string|null>`: id malformado ou inexistente → `null`, e a rota responde 404.
  - `requireRole(...roles)`: preHandler para rotas que não são de projeto.
  - `insertProjectData(db, data: DemoProjectData, opts: { accessOrgIds: string[]; leaderIds: string[] }): Promise<{ projectId: string; zoneIds: Record<string,string>; itemIds: Record<string,string>; stageIds: Record<string,string> }>`. As chaves de `stageIds` são `` `${tag}:${position}` ``. Insere projeto, zonas, itens, etapas (via `buildDemoStages`), tarefas `done`/`todo`, marcos e pendências.
  - Teste: `seedWorld(db): Promise<World>`:
    - Organizações: `factory` "Fábrica", `clientA` "Prefeitura A", `clientB` "Prefeitura B".
    - Usuários `admin`, `leader`, `otherLeader` (fábrica), `clientUserA` (A) e `clientUserB` (B), todos com `SENHA_TESTE`.
    - `projectA` = `DEMO_PROJECT` só com as zonas Z1/Z3 e os itens MR-01, CT-01 e EC-01, acesso [clientA] e líderes [leader].
    - `projectB` = código `'0512'`, zona Z1, item MR-01, acesso [clientB], sem líder.
    - Cada valor carrega `{ id, email }` e, no caso dos projetos, `{ id, itemIds, stageIds }`.
  - Rotas, só admin:
    - `GET/POST /api/orgs`, `PATCH /api/orgs/:id`
    - `GET /api/users?orgId=`, `POST /api/users`, `PATCH /api/users/:id`, `POST /api/users/:id/resend-invite`
    - `POST /api/projects`, `PATCH /api/projects/:projectId` (acesso `admin`)
    - `PUT /api/projects/:projectId/leaders { userIds }`, `PUT /api/projects/:projectId/access { orgIds }`
  - Rotas para qualquer usuário logado:
    - `GET /api/projects` → `{ projects: {id, code, name, city, state, status}[] }`, só os visíveis;
    - `GET /api/projects/:projectId` → `{ project, zones }`.

**Regras de cadastro:**
- `POST /api/users { orgId, name, email, role, jobTitle? }` cria o usuário sem senha e envia o convite.
  - E-mail repetido → 409 `email_taken` "Já existe um usuário com este e-mail.".
  - `role: 'client'` exige org `client`; `admin`/`leader` exigem org `factory`. Fora disso, 400 `invalid` com `fields.role`.
- `PATCH /api/users/:id { active: false }` derruba as sessões do usuário.
- `ProjectCreate`:
  - `code` com 3 a 10 caracteres `[A-Za-z0-9-]`, único → 409 `code_taken` "Já existe um projeto com este código.";
  - `state` com 2 letras;
  - datas no formato `IsoDate`.
- `leaders`: todos os ids precisam ser de role `leader`; `access`: todas as orgs precisam ser `client`. Fora disso, 400.

- [ ] **Passo 1: escrever os testes que falham.**

```ts
// access.test.ts
it('cada papel lista só os projetos que vê', ...)   // admin [0427, 0512]; leader [0427]; otherLeader []; clientUserA [0427]; clientUserB [0512]
it.each([
  ['GET', (w) => `/api/projects/${w.projectA.id}`],
  ['PATCH', (w) => `/api/projects/${w.projectA.id}`],
])('cliente de outra prefeitura recebe 404 em %s', ...) // clientUserB → 404 code 'not_found'
it('id malformado responde 404, não 500', ...)        // GET /api/projects/abc → 404
it('líder designado não altera dados do projeto (só admin)', ...) // leader PATCH project → 403 forbidden
it('projeto visível para duas prefeituras', ...)       // PUT access [clientA, clientB] → clientUserB GET → 200
// admin.test.ts
it('criar usuário envia convite', ...)                  // POST /api/users → 201; t.mail[0].subject === 'Seu acesso ao acompanhamento da UTM'
it('e-mail repetido → 409 email_taken', ...)
it('cliente com papel de líder é recusado', ...)        // role 'leader' em org client → 400 fields.role
it('desativar usuário derruba a sessão dele', ...)      // sessão de clientUserA → /me 401
it('cliente não acessa cadastros', ...)                  // clientUserA GET /api/orgs → 403
it('código de projeto repetido → 409 code_taken', ...)
```

Os testes de isolamento (`it.each`) ficam numa lista exportada, `ISOLATION_ROUTES`. As Tarefas 10, 11 e 13 acrescentam suas rotas a ela.

- [ ] **Passo 2: rodar e ver falhar.** Rode `pnpm vitest run apps/api/test/access.test.ts apps/api/test/admin.test.ts`.
- [ ] **Passo 3: implementar** `guard.ts`, `insert.ts`, `factories.ts`, `admin.ts` e os schemas compartilhados.
- [ ] **Passo 4: rodar e ver passar.**
- [ ] **Passo 5: commit.** `git commit -m "feat(api): papéis, isolamento por cliente e cadastros"`

---

### Tarefa 6: Estrutura do projeto e planejamento

**Arquivos:**
- Criar: `apps/api/src/routes/structure.ts`, `apps/api/src/services/planning.ts`, `packages/shared/src/api/structure.ts`
- Testar: `apps/api/test/structure.test.ts`

**Interfaces:**
- Consome: `loadProject`, `projectIdOf`, `STAGE_TEMPLATES`, `app.deps.bus`.
- Produz:
  - `GET /api/stage-templates` → `{ templates: {key, name, stages: TemplateStage[]}[] }`
  - Zonas:
    - `POST /api/projects/:projectId/zones { code, name, position? }` (admin)
    - `PATCH /api/zones/:id` (admin)
    - `DELETE /api/zones/:id` (admin; com itens → 409 `zone_not_empty` "Mova ou exclua os itens desta zona antes.")
  - Itens:
    - `POST /api/projects/:projectId/items { zoneId, tag, name, kind, weight?: number = 1, position? }` (admin): copia as etapas do modelo `kind` com `percent 0` e datas nulas. Tag repetida → 409 `tag_taken` "Já existe um item com esta tag neste projeto.".
    - `PATCH /api/items/:id { zoneId?, tag?, name?, weight?, position? }` (admin). `weight ≥ 0`; 0 tira o item do cálculo.
    - `DELETE /api/items/:id` (admin)
  - Planejamento:
    - `GET /api/projects/:projectId/planning` (acesso `write`) → `{ contractDelivery, items: PlanningItem[] }`, com `PlanningItem = { itemId, tag, name, zoneCode, weight, stages: { stageId, name, position, weight, plannedStart, plannedEnd }[] }`, ordenado por posição da zona e do item.
    - `PUT /api/projects/:projectId/planning` (acesso `admin`), body `PlanningPut = { contractDelivery?: IsoDate; items: { itemId; weight?: number; stages: { stageId; weight: number; plannedStart: IsoDate|null; plannedEnd: IsoDate|null }[] }[] }` → 204.
  - `applyPlanning(app, projectId, body: PlanningPut): Promise<void>`: valida tudo antes de gravar e grava numa única transação. A Tarefa 13 reutiliza.
  - Toda escrita desta tarefa publica `{ type: 'structure', audience: 'all' }`.

**Validação do planejamento** (400 `invalid`, com `fields` por caminho):
- Etapas de um item que não somam 100: `fields['items.{i}.stages'] = 'Os pesos das etapas de {tag} somam {n}; precisam somar 100.'`
- Início depois do fim: `fields['items.{i}.stages.{j}'] = 'Início depois do fim em {tag} · {etapa}.'`
- `stageId` de outro item ou de outro projeto: 400, com o mesmo formato.

"Preencher por zona e distribuir as datas" é uma ajuda da tela (Parte 2): a tela calcula as datas e envia o `PUT` completo. A API não tem rota para isso.

- [ ] **Passo 1: escrever os testes que falham.**

```ts
it('item novo de equipamento nasce com as 5 etapas do modelo', ...)  // pesos [10,35,5,40,10], visual ['outline','outline','translucent','assembling','assembled'], is_field [f,f,f,t,t], percent 0
it('item de obra civil usa o modelo civil', ...)                     // nomes ['Projeto','Fundação','Estrutura metálica','Cobertura','Fechamento e piso']
it('planejamento com pesos que não somam 100 é recusado e nomeia o item', ...) // fields['items.0.stages'] === 'Os pesos das etapas de CT-01 somam 95; precisam somar 100.'
it('início depois do fim é recusado', ...)                           // fields['items.0.stages.3'] === 'Início depois do fim em CT-01 · Montagem em campo.'
it('nada é gravado se uma linha falha', ...)                        // 2 itens, o 2º inválido → GET planning igual ao anterior
it('líder lê o planejamento mas não altera', ...)                     // leader GET 200; PUT 403
it('zona com itens não é excluída', ...)                               // 409 zone_not_empty
it('tag repetida → 409 tag_taken', ...)
it('escrita avisa o tempo real', ...)                                  // t.bus.subscribe(projectA) recebe { type: 'structure' }
it('item com peso 0 sai da média', ...)                                // PATCH CT-01 weight 0 → GET /api/projects/:id/planning ok; (o % é verificado na Tarefa 9)
```

- [ ] **Passo 2: rodar e ver falhar.** Rode `pnpm vitest run apps/api/test/structure.test.ts`.
- [ ] **Passo 3: implementar** as rotas, `applyPlanning` e os schemas.
- [ ] **Passo 4: rodar e ver passar.**
- [ ] **Passo 5: commit.** `git commit -m "feat(api): zonas, itens, modelos de etapa e planejamento"`

---

### Tarefa 7: Mudanças na hora (etapas, checklist e notas), com feed e snapshot

**Arquivos:**
- Criar: `apps/api/src/services/{changes,feed,snapshots,project-data,stages,tasks}.ts`, `apps/api/src/routes/editing.ts`, `packages/shared/src/api/editing.ts`
- Testar: `apps/api/test/feed-summary.test.ts` (unitário), `apps/api/test/editing.test.ts`

**Interfaces:**
- Consome: `loadProject`, `projectIdOf`, `summarizeProject`, `todayInSaoPaulo`, `Bus`.
- Produz:
  - `interface ChangeInput { itemId: string|null; entity: 'stage'|'task'|'note'|'photo'; entityId: string; field: string; before: unknown; after: unknown; meta?: { stageName?: string; stagePosition?: number; taskText?: string; noteText?: string } }`
  - `recordChanges(tx, app, user: SessionUser, projectId: string, changes: ChangeInput[], opts?: { revertsEventId?: number; audience?: 'all'|'internal' }): Promise<ChangeEventRow[]>`. Em ordem:
    1. descarta as mudanças com `before` igual a `after` (comparação profunda);
    2. insere em `change_events`;
    3. chama `upsertFeed`, a menos que a audiência seja `internal`;
    4. chama `upsertTodaySnapshots`;
    5. depois do commit, publica `{ type: 'item', itemId, audience }`, e também `{ type: 'feed' }` se o feed mudou.
  - `buildFeedSummary(events: { entity; field; before; after; meta }[]): string`: função pura.
  - `upsertFeed(tx, app, user, projectId, itemId, newEvents): Promise<boolean>`
  - `loadProjectCalc(db, projectId, today): Promise<{ input: ProjectCalcInput; rows: { project; zones; items; stages; milestones } }>`. É a única ponte entre o banco e `summarizeProject`. O "marco final" é o de maior `position`, com data `actual_date ?? forecast_date ?? planned_date`.
  - `upsertTodaySnapshots(tx, projectId, today)`: grava escopo projeto, cada zona e cada item, com `actual` e `planned` de `summarizeProject` e `source 'auto'`.
  - `updateStage(app, user, stageId, patch: { percent?: number; forecastEnd?: IsoDate|null }, opts?): Promise<{ events: ChangeEventRow[] }>`
  - `createTask`, `updateTask(patch: { done?: boolean; text?: string })`, `deleteTask` e `createNote`, todas com a mesma assinatura de `(app, user, id, body)`.
  - Rotas, todas com acesso `write`:
    - `PATCH /api/stages/:id { percent?: int 0–100, forecastEnd?: IsoDate|null }` → 200 `{ stage, item: ItemSummary, events: {id, field, before, after}[] }`
    - `POST /api/items/:id/tasks { text }` → 201 `{ task, events }`
    - `PATCH /api/tasks/:id { done?, text? }` → 200 `{ task, events }`
    - `DELETE /api/tasks/:id` → 200 `{ events }`
    - `POST /api/items/:id/notes { text, visibility }` → 201 `{ note, events }`

**Regras de `updateStage`:**
- Com "hoje" = `todayInSaoPaulo(clock())`:
  - `percent > 0` e `actual_start` nulo → `actual_start = hoje`;
  - `percent === 0` → `actual_start = null`;
  - `percent === 100` e `actual_end` nulo → `actual_end = hoje`;
  - `percent < 100` → `actual_end = null`.
- Só `percent` e `forecastEnd` viram eventos. As datas realizadas são consequência e são recalculadas também no desfazer e no restaurar.
- `meta` leva `stageName` e `stagePosition`.

**Regras do feed:**
- Antes de criar uma entrada, procura a última do mesmo `user_id` e `item_id` com `ended_at ≥ agora − 30 min`. Se achar, acrescenta os eventos a ela e atualiza `ended_at`. Se não, cria uma nova.
- O `summary` é gerado sempre a partir de **todos** os eventos da entrada, que se compensam: 60 → 75 → 60 some do resumo. Partes separadas por `" · "`, nesta ordem:
  1. etapas por `stagePosition`: `"{etapa} {primeiro before}% → {último after}%"`;
  2. previsões: `"previsão {etapa}: dd/mm → dd/mm"`, com `"—"` para nulo;
  3. fotos: `"1 foto"` ou `"{n} fotos"`, contando adicionadas menos removidas;
  4. tarefas concluídas: `"concluído: {texto}"` (várias separadas por `", "`);
  5. tarefas reabertas: `"reaberto: {texto}"`;
  6. tarefas novas: `"nova tarefa: {texto}"`.
- Nota de cliente vai para `client_note`, guardando a última da janela.
- Se `summary` fica vazio e não há `client_note`, a entrada é apagada. É a única exceção à regra de não apagar, e vale só para `feed_entries`.
- Nota interna nunca toca o feed.

- [ ] **Passo 1: escrever os testes que falham.**

```ts
// feed-summary.test.ts
it('formato do resumo', () => {
  expect(buildFeedSummary([
    ev('stage', 'percent', 60, 70, { stageName: 'Montagem em campo', stagePosition: 3 }),
    ev('stage', 'percent', 70, 75, { stageName: 'Montagem em campo', stagePosition: 3 }),
    ev('photo', 'added', null, 'p1'), ev('photo', 'added', null, 'p2'),
    ev('task', 'done', false, true, { taskText: 'Escada de acesso' }),
  ])).toBe('Montagem em campo 60% → 75% · 2 fotos · concluído: Escada de acesso');
});
it('mudanças que se anulam somem', () => {
  expect(buildFeedSummary([ev('stage', 'percent', 60, 75, m), ev('stage', 'percent', 75, 60, m)])).toBe('');
});
it('previsão', () => {
  expect(buildFeedSummary([ev('stage', 'forecastEnd', '2027-01-20', '2027-01-25', m)])).toBe('previsão Montagem em campo: 20/01 → 25/01');
});
```

```ts
// editing.test.ts — seedWorld; stage = w.projectA.stageIds['CT-01:3'] (60%)
it('líder altera % e recebe o item recalculado', ...)        // PATCH percent 75 → 200; item.percent === 80; events.length === 1
it('reenviar o mesmo valor não cria evento nem feed', ...)    // 2º PATCH 75 → events [] ; feed_entries count 1
it('duas mudanças em 10 min viram uma entrada', ...)          // 75, advance(10 min), 80 → 1 entrada, summary 'Montagem em campo 60% → 80%'
it('depois de 31 min abre outra entrada', ...)                // 2 entradas
it('ir e voltar ao mesmo valor apaga a entrada', ...)         // 75 → 60 → 0 entradas
it('100% grava fim real no dia de Brasília', ...)             // t.clock.set('2026-12-14T01:30:00Z'); PATCH 100 → stage.actualEnd === '2026-12-13'; snapshot date '2026-12-13'
it('voltar de 100 limpa o fim real', ...)
it('snapshot do dia é atualizado a cada mudança', ...)        // progress_snapshots(project, '2026-12-13', 'project').actual === summary percent
it('nota interna não entra no feed; nota de cliente entra', ...) // interna → 0 entradas; cliente → client_note === texto
it('tarefa concluída entra no feed', ...)                     // summary contém 'concluído: Escada de acesso'
it('cliente não edita (403) e líder de outro projeto não vê (404)', ...)
it('percent 101 → 400', ...)
```

- [ ] **Passo 2: rodar e ver falhar.** Rode `pnpm vitest run apps/api/test/feed-summary.test.ts apps/api/test/editing.test.ts`.
- [ ] **Passo 3: implementar** os serviços e as rotas. As escritas rodam em `db.transaction`. A publicação no bus fica depois do commit.
- [ ] **Passo 4: rodar e ver passar.**
- [ ] **Passo 5: commit.** `git commit -m "feat(api): mudanças na hora com feed agrupado e snapshot diário"`

---

### Tarefa 8: Desfazer, histórico e restaurar

**Arquivos:**
- Criar: `apps/api/src/services/history.ts`, `apps/api/src/routes/history.ts`
- Testar: `apps/api/test/history.test.ts`

**Interfaces:**
- Consome: `recordChanges` (com `revertsEventId`), `updateStage`, `updateTask` e `deleteTask`.
- Produz:
  - `undoEvent(app, user, eventId): Promise<{ events }>`
  - `restoreEvent(app, user, eventId): Promise<{ events }>`
  - `listItemHistory(db, itemId): Promise<HistoryRow[]>`, com `HistoryRow = { id; at; user: { id; name }; entity; field; label; before; after; revertsEventId: number|null }`, do mais novo para o mais antigo. `label` é, por exemplo, `"Montagem em campo · %"`, `"Montagem em campo · previsão"`, `"Tarefa · Escada de acesso"` ou `"Foto"`.
  - Rotas, todas com acesso `write`:
    - `POST /api/events/:id/undo` → 200 `{ events }`
    - `POST /api/events/:id/restore` → 200 `{ events }`
    - `GET /api/items/:id/history` → `{ history: HistoryRow[] }` (cliente → 403)

**Regras:**
- **Desfazer:**
  - Só quem fez a mudança. Outro usuário → 403.
  - Até 60 s depois de `at`. Depois disso, 409 `undo_expired` "O prazo para desfazer passou. Use o histórico.".
  - Evento já desfeito → 409 `already_undone`.
  - O valor atual precisa ser igual a `after`. Se não for, 409 `conflict` "Este valor já foi alterado por {nome} às {hh:mm}. Use o histórico para restaurar.", com o horário de Brasília e o nome de quem fez a última mudança naquele campo.
  - O que pode ser desfeito:
    - `stage.percent` e `stage.forecastEnd`: volta ao `before`;
    - `task.done` e `task.text`: volta ao `before`;
    - `task.created`: apaga a tarefa;
    - `note.created`: apaga a nota.
  - Todo desfazer passa por `recordChanges` com `revertsEventId`.
- **Restaurar:** leader ou admin, sem prazo e sem checagem de igualdade. Só para `stage.percent`, `stage.forecastEnd`, `task.done` e `task.text`. Grava o `before` do evento escolhido.

- [ ] **Passo 1: escrever os testes que falham.**

```ts
it('desfazer em 10 s volta o valor e o feed', ...)            // 60→75, undo → stage.percent 60; 0 entradas no feed
it('desfazer depois de 61 s → 409 undo_expired', ...)
it('desfazer depois que outro líder mudou → 409 com o nome dele', ...) // leader 60→75; admin 75→90; leader undo → 409, message contém o nome do admin; percent continua 90; history tem 2 eventos
it('desfazer duas vezes → 409 already_undone', ...)
it('outro usuário não desfaz', ...)                            // admin undo do evento do leader → 403
it('desfazer tarefa criada a apaga', ...)
it('restaurar põe o valor antigo, sem prazo', ...)             // advance(2 dias); restore evento 60→75 (estando em 90) → 60
it('histórico lista quem, quando, antes e depois', ...)        // history[0].user.name; label 'Montagem em campo · %'
it('cliente não vê o histórico', ...)                          // clientUserA → 403
```

- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: implementar.**
- [ ] **Passo 4: rodar e ver passar.**
- [ ] **Passo 5: commit.** `git commit -m "feat(api): desfazer, histórico por item e restaurar"`

---

### Tarefa 9: Leitura (visão geral, curva, feed e detalhe do item) e projeto de demonstração

**Arquivos:**
- Criar: `apps/api/src/services/{kpis,curve}.ts`, `apps/api/src/routes/reading.ts`, `apps/api/src/seed/demo.ts`, `packages/shared/src/api/overview.ts`
- Testar: `apps/api/test/overview.test.ts`, `apps/api/test/curve.test.ts`

**Interfaces:**
- Consome: `loadProjectCalc`, `summarizeProject`, `insertProjectData` e `DEMO_PROJECT`.
- Produz:
  - `seedDemoProject(db, opts: { accessOrgIds; leaderIds }): Promise<{ projectId; itemIds; stageIds }>`: `insertProjectData(DEMO_PROJECT)`.
  - `buildOverview(app, user: SessionUser, projectId: string): Promise<OverviewResponse>`: monta a resposta abaixo. A rota e a planilha (Tarefa 13) usam esta função.
  - `GET /api/projects/:projectId/overview` (`read`) → `OverviewResponse`:

    ```ts
    {
      project: { id, code, name, city, state, status, statusLabel, contractDate, contractDelivery, showDemoModel, lastUpdateAt },
      summary: ProjectSummary,
      zones: { id, code, name, position, percent, plannedPercent, itemCount }[],
      items: { id, zoneId, tag, name, kind, weight, position, updatedAt, currentStageName,
               percent, plannedPercent, currentStage, visual, forecastEnd, deviationDays, situation,
               stages: { id, name, position, weight, percent, plannedStart, plannedEnd, forecastEnd, actualStart, actualEnd, isField, visual }[] }[],
      milestones: { id, name, plannedDate, forecastDate, actualDate, note, position, status: 'done'|'on_track'|'at_risk' }[],
      pendings: { id, title, owner, dueDate, status, note, dueSoon: boolean, overdue: boolean }[],
      kpis: {
        progress: { percent, plannedPercent, deltaPp, spark: number[] },
        delivery: { forecast, contract, deviationDays, daysLeft },
        equipment: { assembled, total, assembling, inTransit },
        civil: { percent, remaining: string[] },
        pendings: { open, dueIn7Days },
      },
      stageFunnel: { label, count, itemIds }[],
      fieldSchedule: { zoneId, plannedStart, plannedEnd, actualStart, forecastEnd, deviationDays, situation }[],
      feed: FeedItem[],   // 10 mais recentes
    }
    ```

  - `FeedItem = { id, itemId, itemName, itemTag, user: { name }, startedAt, endedAt, summary, clientNote, photos: { id, thumbUrl }[] }`. As fotos ficam vazias até a Tarefa 11.
  - `GET /api/projects/:projectId/feed?before=<ISO>&limit=20` → `{ feed: FeedItem[], nextBefore: string|null }`
  - `GET /api/projects/:projectId/curve` → `{ points: { date: IsoDate; planned: number|null; actual: number|null }[]; today: IsoDate; contractDelivery: IsoDate|null }`
  - `GET /api/items/:id` (`read`) → `{ item: <a mesma linha de items>, tasks: { todo: {id, text}[], done: {id, text, doneAt, doneBy: {name}}[] }, notes: {id, text, visibility, author: {name}, createdAt}[], photos: [] }`. Para o papel `client`, `notes` traz só as de `visibility 'client'`.

**Regras dos números:**
- `kpis.progress`:
  - `deltaPp = percent − plannedPercent`;
  - `spark` = os 12 últimos valores `actual` não nulos da curva, até hoje.
- `kpis.equipment` (só itens de equipamento):
  - `assembled` = estado visual `assembled` ou `tested`;
  - `assembling` = `assembling`;
  - `inTransit` = `translucent`.
- `kpis.civil`:
  - `percent` = média ponderada dos itens civis;
  - `remaining` = textos das tarefas abertas dos itens civis.
- `kpis.pendings`:
  - `open` = quantas estão abertas;
  - `dueIn7Days` = abertas com `0 ≤ daysBetween(hoje, dueDate) ≤ 7`;
  - na lista, `overdue` = aberta com prazo antes de hoje.
- `milestones.status`:
  - com `actualDate`, `done`;
  - com `(forecastDate ?? plannedDate) > plannedDate`, `at_risk`;
  - nos demais casos, `on_track`.
- `stageFunnel`:
  - uma barra para cada etapa do modelo de equipamento, mais "Concluído";
  - conta os equipamentos por `currentStage`;
  - `null` conta como Concluído.
- `fieldSchedule`, para cada zona com itens:
  - `plannedStart` = menor `plannedStart` das etapas de campo;
  - `plannedEnd` = maior `plannedEnd` da última etapa dos itens;
  - `actualStart` = menor `actualStart` das etapas de campo;
  - `forecastEnd` = maior `itemForecastEnd`;
  - desvio e situação calculados por `daysBetween` e `situationOf`.
- `item.updatedAt` = o `at` mais recente de `change_events` do item (ou `null`). `project.lastUpdateAt` = o mais recente do projeto.
- Curva:
  - Pontos a cada 7 dias. Começa em `start` = menor `plannedStart` de todas as etapas (se não houver, `contractDate`). Vai até `end` = o maior entre o maior `plannedEnd` e `forecastDelivery`. Se hoje não cair na grade, entra como ponto a mais.
  - `planned` = `weightedAverage` dos `plannedPercentAt` dos itens na data.
  - `actual` só existe para datas até hoje:
    - hoje → `summary.percent`;
    - antes de hoje → o snapshot de escopo projeto mais recente com `date ≤ d`, de qualquer `source`; sem snapshot → `null`.

- [ ] **Passo 1: escrever os testes que falham.** Use `seedDemoProject` com acesso [clientA] e líder [leader].

```ts
it('números do projeto de demonstração', ...) // displayPercent(summary.percent) '63'; zona Z3 '55'; item CT-01 percent 74; CIV-01 deviationDays 8 situation 'late'
it('indicadores', ...) // equipment { assembled: 2, total: 12, assembling: 4, inTransit: 2 }; delivery { forecast: '2027-03-19', contract: '2027-03-15', deviationDays: 4, daysLeft: 96 }; pendings { open: 2, dueIn7Days: 1 }
it('funil de etapas', ...) // [['Projeto',0],['Fabricação',4],['Transporte',2],['Montagem em campo',4],['Testes',1],['Concluído',1]]
it('marcos', ...) // 'Montagem concluída' at_risk; 'Contrato assinado' done; 'Testes e comissionamento' on_track
it('item com peso 0 não conta', ...) // PATCH CT-01 weight 0 → zona Z3 = média de EC-01, BR-01, SM-01
it('cliente não vê nota interna no detalhe', ...) // nota interna + nota cliente → clientUserA vê 1; leader vê 2
it('cliente de outra prefeitura → 404 em overview, curve, feed e item', ...) // acrescenta as rotas a ISOLATION_ROUTES
it('curva: hoje usa o % atual e o passado vem dos snapshots', ...) // insere snapshot 2026-11-29 actual 55 → o último ponto da grade antes de hoje (entre 06/12 e 12/12) tem actual 55; ponto de hoje actual ≈ 63.4; pontos futuros actual null
it('feed paginado do mais novo para o mais antigo', ...)
```

- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: implementar** `seedDemoProject`, `kpis.ts`, `curve.ts`, `reading.ts` e o schema `OverviewResponse` em `@tony/shared`. A Parte 3 vai importar dele os tipos da tela do cliente.
- [ ] **Passo 4: rodar e ver passar.**
- [ ] **Passo 5: commit.** `git commit -m "feat(api): visão geral, curva, feed e detalhe do item"`

---

### Tarefa 10: Tempo real (SSE com LISTEN/NOTIFY)

**Arquivos:**
- Criar: `apps/api/src/realtime/{pg-bus,stream}.ts`
- Modificar: `apps/api/test/helpers.ts` (opção `bus: 'pg'`)
- Testar: `apps/api/test/realtime.test.ts`

**Interfaces:**
- Consome: `Bus`, `loadProject` e as escritas das Tarefas 6 e 7.
- Produz:
  - `createPgBus(databaseUrl: string): Promise<Bus>`:
    - `publish` executa `select pg_notify('tony_events', $1)` com `JSON.stringify({ projectId, event })` (bem abaixo do limite de 8000 bytes, porque o evento só leva tipo e id);
    - um `pg.Client` dedicado escuta com `LISTEN tony_events` e repassa aos inscritos locais do projeto.
  - `GET /api/projects/:projectId/stream` (`read`): resposta SSE.
- Teste: `readSse(url, headers, untilEvents: number, timeoutMs = 3000): Promise<{event: string; data: any}[]>`, com `fetch` e leitura do corpo em streaming sobre `app.listen({ port: 0 })`.

**Regras do SSE:**
- Cabeçalhos: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no`. Use `reply.hijack()`.
- Ao conectar, envia `event: ready` com `data: {}`.
- Cada evento sai como `event: change` com `data: {"type":"item","itemId":"…"}`.
- Comentário `: ping` a cada 25 s.
- Para o papel `client`, eventos com `audience: 'internal'` não são enviados.
- Ao fechar a conexão, cancela a inscrição e o timer.

- [ ] **Passo 1: escrever os testes que falham.**

```ts
it('cliente conectado recebe aviso quando o líder muda um %', ...)  // stream clientUserA → ready; leader PATCH → change { type: 'item', itemId: CT-01 } em < 2 s
it('nota interna avisa o líder mas não o cliente', ...)            // dois streams; leader recebe; cliente recebe só 'ready' em 1 s
it('stream de projeto alheio → 404', ...)                           // clientUserB; e acrescentar a ISOLATION_ROUTES
it('duas instâncias da API compartilham eventos pelo Postgres', ...) // app1 e app2 com createPgBus; stream em app2; PATCH em app1 → app2 recebe change
```

- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: implementar.**
- [ ] **Passo 4: rodar e ver passar.**
- [ ] **Passo 5: commit.** `git commit -m "feat(api): tempo real por SSE com LISTEN/NOTIFY"`

---

### Tarefa 11: Fotos e documentos

**Arquivos:**
- Criar: `apps/api/src/storage/{storage,s3,memory}.ts`, `apps/api/src/services/{photos,documents}.ts`, `apps/api/src/routes/files.ts`, `packages/shared/src/api/files.ts`
- Modificar: `apps/api/src/services/history.ts` (desfazer `photo.added`), `apps/api/src/routes/reading.ts` (fotos no detalhe do item e no feed), `apps/api/test/helpers.ts`
- Testar: `apps/api/test/photos.test.ts`, `apps/api/test/documents.test.ts`

**Interfaces:**
- Consome: `recordChanges` (entity `photo`, fields `added`/`removed`) e `loadProject`.
- Produz:
  - `interface Storage { presignPut(key, contentType, maxBytes): Promise<{ url: string; headers: Record<string,string> }>; presignGet(key, opts?: { downloadName?: string }): Promise<string>; head(key): Promise<{ size: number; contentType: string } | null>; get(key): Promise<Buffer>; put(key, body: Buffer, contentType): Promise<void>; delete(key): Promise<void> }`
  - `createS3Storage(config.s3): Storage`: URLs assinadas por 600 s, `forcePathStyle` no MinIO.
  - `createMemoryStorage(): Storage`: `presignPut` devolve `memory://{key}`; nos testes, o envio é simulado com `storage.put`.
  - Fotos:
    - `POST /api/projects/:projectId/photos/upload-url { itemId?: string; contentType; size }` (`write`) → 201 `{ photoId, uploadUrl, headers }`, criando `photos` com status `pending` e chave `projects/{projectId}/photos/{photoId}/original`.
    - `POST /api/photos/:id/confirm { caption?: string; origin: 'factory'|'site'; takenAt?: string }` (`write`) → 200 `{ photo: PhotoDto }`.
    - `DELETE /api/photos/:id` (`write`) → 200 `{ events }`.
    - `GET /api/projects/:projectId/photos?zoneId&itemId&origin&from&to&before&limit=40` (`read`) → `{ photos: PhotoDto[], nextBefore }`, só fotos `ready`, da mais nova para a mais antiga por `taken_at`.
    - `PhotoDto = { id, itemId, itemName, zoneId, caption, origin, takenAt, thumbUrl, mediumUrl, originalUrl }`
  - Documentos:
    - `POST /api/projects/:projectId/documents/upload-url { name, category, contentType, size }` (`write`) → 201 `{ documentId, uploadUrl, headers }`
    - `POST /api/documents/:id/confirm` (`write`) → 200 `{ document }`
    - `GET /api/projects/:projectId/documents` (`read`) → `{ documents: { id, name, category, contentType, sizeBytes, createdAt }[] }`
    - `GET /api/documents/:id/download` (`read`) → 302 para a URL assinada, com `downloadName = name`
    - `DELETE /api/documents/:id` (`write`)

**Regras:**
- **Fotos.**
  - Tipos aceitos: `image/jpeg`, `image/png` e `image/webp`. Outros → 415 `unsupported_type` "Formato não aceito. Envie JPG, PNG ou WebP.".
  - Tamanho máximo de 20 MB. Acima → 413 `too_large` "Foto maior que 20 MB.".
  - Ao confirmar:
    1. `head` precisa existir; se não, 400 `upload_missing` "Envio da foto não encontrado. Tente de novo.";
    2. o tamanho real precisa estar dentro do limite;
    3. com sharp, aplica `.rotate()` (EXIF) e gera `thumb.webp` (largura 480) e `medium.webp` (largura 1600), qualidade 80, sem aumentar imagem pequena;
    4. `taken_at` = `takenAt` do pedido, ou o instante atual;
    5. status `ready`, evento `photo.added` (o feed mostra "1 foto") e publicação de `{ type: 'photos' }`.
  - **Confirmar de novo uma foto já `ready`** devolve a mesma foto, sem evento novo.
  - Apagar remove os três objetos e a linha e grava `photo.removed`.
  - Desfazer `photo.added` apaga a foto, com as regras de prazo da Tarefa 8.
  - O detalhe do item mostra as 3 fotos mais recentes. Cada entrada do feed mostra as fotos dos seus eventos `photo.added`.
- **Documentos.**
  - Até 100 MB.
  - Tipos: `application/pdf`, `image/jpeg`, `image/png`, `image/webp`, docx (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`), xlsx (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`), `application/zip`, `image/vnd.dwg` e `application/acad`. Outros → 415 "Formato não aceito.".
  - Publicam `{ type: 'documents' }`. Não geram evento de item.

- [ ] **Passo 1: escrever os testes que falham.**

```ts
// gera um JPEG 2000×1500 com sharp({ create: { width: 2000, height: 1500, channels: 3, background: '#557755' } }).jpeg().toBuffer()
it('fluxo completo: pedir URL, enviar, confirmar', ...) // thumb com largura 480 (sharp(metadata) do objeto gerado); medium 1600; status ready; feed summary contém '1 foto'
it('formato não aceito → 415', ...)                    // contentType 'image/heic'
it('foto de 25 MB → 413', ...)
it('confirmar sem ter enviado → 400 upload_missing', ...)
it('confirmar duas vezes não duplica', ...)            // 2º confirm 200; change_events com field 'added' = 1; feed '1 foto'
it('cliente da prefeitura vê a foto com URL assinada', ...) // clientUserA GET photos → thumbUrl começa com 'memory://'
it('cliente de outra prefeitura → 404 em fotos e documentos', ...) // lista de fotos, download de documento; acrescentar a ISOLATION_ROUTES
it('desfazer a foto a apaga', ...)
it('documento: enviar, listar e baixar', ...)          // download → 302 com location
```

- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: implementar.** `createS3Storage` usa `PutObjectCommand` e `GetObjectCommand` com `getSignedUrl`. No `presignPut`, o tamanho vai em `ContentLength`.
- [ ] **Passo 4: rodar e ver passar.**
- [ ] **Passo 5: commit.** `git commit -m "feat(api): fotos com miniaturas e documentos por URL assinada"`

---

### Tarefa 12: Marcos e pendências do cliente

**Arquivos:**
- Criar: `apps/api/src/routes/{milestones,pendings}.ts`, com os schemas em `packages/shared/src/api/structure.ts`
- Testar: `apps/api/test/milestones.test.ts`

**Interfaces:**
- Consome: `loadProject`, `projectIdOf` e o bus.
- Produz:
  - Marcos:
    - `POST /api/projects/:projectId/milestones { name, plannedDate, note?, position? }` (`admin`)
    - `PATCH /api/milestones/:id { name?, plannedDate?, position?, forecastDate?, actualDate?, note? }` (`write`). O líder só pode enviar `forecastDate`, `actualDate` e `note`; qualquer outro campo → 403 `forbidden` "Só o administrador altera nome, ordem e data planejada.".
    - `DELETE /api/milestones/:id` (`admin`)
  - Pendências (`write`):
    - `POST /api/projects/:projectId/pendings { title, owner, dueDate, note? }`
    - `PATCH /api/pendings/:id { title?, owner?, dueDate?, status?, note? }`
    - `DELETE /api/pendings/:id`
  - As escritas publicam `{ type: 'milestones' }` ou `{ type: 'pendings' }`, e as respostas trazem a linha atualizada.

- [ ] **Passo 1: escrever os testes que falham.**

```ts
it('líder registra data realizada de um marco', ...)        // 200; overview status 'done'
it('líder não renomeia marco', ...)                         // 403 com a mensagem acima
it('previsão depois do planejado deixa o marco em risco', ...) // overview status 'at_risk'
it('líder cria pendência e ela aparece como "vence em 7 dias"', ...) // dueDate hoje+7 → dueSoon true; kpis.pendings.dueIn7Days +1
it('cliente não cria pendência', ...)                       // 403
it('a entrega prevista acompanha o marco final', ...)       // PATCH forecast do último marco para 2027-03-25 → kpis.delivery.deviationDays 10
```

- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: implementar.**
- [ ] **Passo 4: rodar e ver passar.**
- [ ] **Passo 5: commit.** `git commit -m "feat(api): marcos e pendências do cliente"`

---

### Tarefa 13: Planilha (exportação e importação do planejamento)

**Arquivos:**
- Criar: `apps/api/src/export/{xlsx,planning-io}.ts`, `apps/api/src/routes/spreadsheet.ts`
- Testar: `apps/api/test/spreadsheet.test.ts`

**Interfaces:**
- Consome: a montagem do `OverviewResponse` da Tarefa 9 (extraída para `buildOverview(app, user, projectId)`), mais `applyPlanning` e o `GET` do planejamento.
- Produz:
  - `buildProjectWorkbook(o: OverviewResponse): Promise<Buffer>`
  - `buildPlanningTemplate(p: PlanningItem[]): Promise<Buffer>`
  - `parsePlanningFile(buf: Buffer, filename: string, current: PlanningItem[]): { payload: PlanningPut; changes: { tag; stage; field: 'weight'|'plannedStart'|'plannedEnd'; before; after }[]; errors: { row: number; message: string }[] }`
  - Rotas:
    - `GET /api/projects/:projectId/export.xlsx` (`read`), com `Content-Disposition: attachment; filename="UTM-{code}-{hoje}.xlsx"`
    - `GET /api/projects/:projectId/planning/template.xlsx` (`admin`)
    - `POST /api/projects/:projectId/planning/import?apply=0|1` (`admin`; multipart com um arquivo de até 5 MB, `.xlsx` ou `.csv`) → 200 `{ changes, errors }`. Com `apply=1` e sem erros, chama `applyPlanning`. Com erros, responde 400 `invalid_file` com `{ changes, errors }` e não grava nada.

**Conteúdo da exportação** (cabeçalhos exatos):
- Aba `Itens`: Tag · Item · Zona · Etapa atual · Progresso (%) · Término previsto · Desvio (dias) · Situação · Atualizado em.
  - Progresso arredondado por `displayPercent`.
  - Datas como data do Excel no formato `dd/mm/yyyy`.
  - Situação pelo `SITUATION_LABEL`.
- Aba `Etapas`: Tag · Item · Etapa · Peso · Progresso (%) · Início planejado · Fim planejado · Previsão · Início real · Fim real.
- Aba `Marcos`: Marco · Data planejada · Previsão · Data realizada · Situação · Observação.
- Nenhuma nota, tarefa ou dado interno.

**Importação:**
- O modelo tem uma aba `Planejamento`: Tag · Item · Etapa · Peso · Início planejado · Fim planejado.
- No CSV, o separador (`;` ou `,`) é detectado pela linha de cabeçalho.
- Datas lidas com `parseDateLoose`. Peso aceita `10` ou `10,0`.
- Cada linha é casada por (Tag, Etapa), sem diferenciar maiúsculas e sem espaços nas pontas. A coluna Item é ignorada.
- Erros (n = linha da planilha, contando o cabeçalho como 1):
  - `Linha {n}: item {tag} não existe neste projeto.`
  - `Linha {n}: etapa {etapa} não existe em {tag}.`
  - `Linha {n}: data inválida em {coluna}.`
- Itens e etapas que não aparecem na planilha ficam como estão. O `payload` completa com os valores atuais, para que `applyPlanning` valide a soma 100.

- [ ] **Passo 1: escrever os testes que falham.**

```ts
it('exportação abre e traz os números da tela', ...) // exceljs lê; aba 'Itens' linha de CT-01: Progresso 74, Situação 'Atenção'; aba 'Marcos' tem 8 linhas
it('exportação não traz nota interna', ...)          // cria nota interna 'falta parafuso M16' → nenhum valor de célula contém o texto
it('cliente de outra prefeitura → 404', ...)          // acrescentar export.xlsx a ISOLATION_ROUTES
it('modelo baixado, editado e importado (prévia)', ...) // muda Fim planejado de CT-01 · Montagem em campo → changes.length 1, nada gravado
it('importação com apply=1 grava', ...)
it('CSV com ; e datas dd/mm/aaaa', ...)
it('tag desconhecida dá erro com o número da linha e não grava nada', ...) // errors[0].message 'Linha 3: item XX-99 não existe neste projeto.'
it('pesos que não somam 100 voltam com a mensagem do planejamento', ...)    // 400 invalid, fields['items.0.stages']
```

- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: implementar** com exceljs e `@fastify/multipart`.
- [ ] **Passo 4: rodar e ver passar.**
- [ ] **Passo 5: commit.** `git commit -m "feat(api): planilha do projeto e importação do planejamento"`

---

### Tarefa 14: Snapshot diário, histórico manual, seed e inicialização

**Arquivos:**
- Criar: `apps/api/src/jobs/{daily-snapshots,scheduler}.ts`, `apps/api/src/routes/baseline.ts`, `apps/api/src/seed/cli.ts`
- Modificar: `apps/api/src/server.ts`, `apps/api/package.json` (scripts `dev`, `seed`, `start`), `README.md`
- Testar: `apps/api/test/jobs.test.ts`

**Interfaces:**
- Consome: `upsertTodaySnapshots`, `seedDemoProject`, `createPgBus`, `createS3Storage`, `createSmtpMailer` e `buildApp`.
- Produz:
  - `runDailySnapshots(db, today: IsoDate): Promise<number>`: projetos com status diferente de `delivered`. Devolve quantos processou. Pode rodar de novo sem duplicar (upsert).
  - `startScheduler(config, db): Promise<{ stop(): Promise<void> }>`: pg-boss com `schedule('daily-snapshots', '5 0 * * *', null, { tz: 'America/Sao_Paulo' })`, e o worker chama `runDailySnapshots(db, todayInSaoPaulo())`.
  - `PUT /api/projects/:projectId/baseline { months: { month: 'YYYY-MM'; percent: number }[] }` (`admin`) → 204.
    - Substitui todos os snapshots `manual` de escopo projeto. Cada mês é gravado no último dia do mês, com `planned` nulo.
    - Mês atual ou futuro → 400 `fields['months.{i}'] = 'Só meses anteriores ao atual.'`.
    - Mês que já tem snapshot automático → 400 `'Já há registro automático em {mm/aaaa}.'`.
  - `runSeed(db): Promise<{ created: boolean }>`:
    - recusa se `NODE_ENV === 'production'`;
    - se o projeto `0427` já existe, devolve `created: false`;
    - se não, cria a org `factory` "Fábrica (demonstração)" e a org `client` "Cliente Exemplo";
    - cria os usuários `admin@demo.local` (admin), `lider@demo.local` (leader) e `cliente@demo.local` (client), com senha `demo-tony-1234`;
    - chama `seedDemoProject` com acesso [Cliente Exemplo] e líder [lider].
  - `pnpm --filter @tony/api seed` roda migrações, `ensureStageTemplates` e `runSeed`, e imprime as credenciais.
  - `server.ts` completo: config → migrações → `ensureStageTemplates` → `createPgBus` → `createS3Storage` → `createSmtpMailer` → `buildApp` → `startScheduler` → `listen({ host: '0.0.0.0', port })`. Encerra tudo de forma limpa no SIGTERM.

- [ ] **Passo 1: escrever os testes que falham.**

```ts
it('snapshot diário grava projeto, zonas e itens e pode repetir', ...) // seedWorld; runDailySnapshots(db,'2026-12-13') → 2; linhas de projectA: 1 projeto + 2 zonas + 3 itens; rodar de novo → mesma contagem
it('projeto entregue não recebe snapshot', ...)
it('histórico manual aparece na curva', ...)          // PUT baseline [{month:'2026-09', percent: 30}] → ponto da curva com data ≥ 2026-09-30 e < próximo snapshot tem actual 30
it('mês atual é recusado', ...)                       // month '2026-12' → 400 'Só meses anteriores ao atual.'
it('seed cria o projeto de demonstração uma vez só', ...) // runSeed 2× → created true, depois false; overview '63'
```

- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: implementar.**
- [ ] **Passo 4: rodar e ver passar.** A suíte inteira precisa passar: `pnpm test`, e `pnpm typecheck` sem erros.
- [ ] **Passo 5: verificação manual.**
  1. `docker compose -f infra/docker-compose.yml up -d`
  2. `pnpm --filter @tony/api seed`
  3. `pnpm --filter @tony/api dev`
  4. `curl -s -c /tmp/c -H 'x-requested-with: tony' -H 'content-type: application/json' -d '{"email":"cliente@demo.local","password":"demo-tony-1234"}' localhost:3000/api/auth/login` deve devolver o usuário.
  5. Com o id de `GET /api/projects`, `GET /api/projects/{id}/overview` deve devolver `summary.percent` ≈ 63,4.
- [ ] **Passo 6: commit.** `git commit -m "feat(api): snapshot diário, histórico manual, seed e inicialização"`

---

## Checagem final da Parte 1

- `pnpm test` e `pnpm typecheck` passam do zero (banco de teste recriado).
- Cada linha do "Foco da revisão" tem um teste passando nas tarefas indicadas.
- `ISOLATION_ROUTES` cobre: projeto, overview, curve, feed, item, histórico, stream, fotos, download de documento e export.xlsx.
- Nenhuma rota de escrita aceita requisição sem `X-Requested-With: tony`.
